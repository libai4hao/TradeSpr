import { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
  TIMELINES,
  generatePriceSeriesTimeline,
  getRealRateForPair,
} from '@/data/forex-trading';
import { loadSimulationSnapshot } from '../../simulation-persistence';
import { resolveSimulationStart } from './start-simulation';
import { useForexMarket } from './useForexMarket';
import { useForexAudio } from './useForexAudio';
import { useForexAccount } from './useForexAccount';

export interface ForexSimulationProps {
  simTime: Date;
  isRunning: boolean;
  timelineId: string;
  timelineStartMs: number;
  timelineEndMs: number;
  /** 新闻 dayOffset 的计数起点（current 传进度窗口起点，独立时间线传时间线起点） */
  newsAnchorMs?: number;
  simStarted: boolean;
  initialBalance: number;
  /** 当前节点是否允许真实汇率锚定（仅 now/1d/7d 等近期窗口；历史节点为 false） */
  anchorEnabled?: boolean;
  onTimelineChange: (id: string) => void;
  onStartSimulation: (startTime: Date) => void;
  onPauseSimulation: () => void;
  onEndSimulation: () => void;
  onInitialBalanceChange: (val: number) => void;
  onSkipToEnd?: () => void;
}

/**
 * FX 模拟交易的对外门面：组合行情（useForexMarket）、音乐（useForexAudio）、
 * 交易账本（useForexAccount）三个内部 hook，补齐走势/派生指标与「开始/重置」等跨域动作。
 */
export function useForexSimulation(props: ForexSimulationProps) {
  const {
    simTime,
    timelineId,
    timelineStartMs,
    timelineEndMs,
    newsAnchorMs,
    simStarted,
    initialBalance,
    anchorEnabled = true,
    onTimelineChange,
    onStartSimulation,
    onSkipToEnd,
  } = props;

  const restored = useMemo(() => loadSimulationSnapshot(), []);
  const timeline = useMemo(
    () => TIMELINES.find((t) => t.id === timelineId) ?? TIMELINES[0],
    [timelineId],
  );

  // 连续 toast 时重置计时器，且卸载时清理，避免对已卸载组件 setState
  const [toast, setToast] = useState<{ type: 'success' | 'error'; msg: string } | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const clearToastTimer = useCallback(() => {
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
  }, []);
  useEffect(() => clearToastTimer, [clearToastTimer]);

  const showToast = useCallback((type: 'success' | 'error', msg: string) => {
    clearToastTimer();
    setToast({ type, msg });
    toastTimerRef.current = window.setTimeout(() => {
      toastTimerRef.current = null;
      setToast(null);
    }, 2500);
  }, [clearToastTimer]);

  const market = useForexMarket({
    simTime,
    timelineId,
    timeline,
    anchorEnabled,
    simStarted,
    restored,
  });
  const audio = useForexAudio({ timelineId, timeline, showToast });
  const account = useForexAccount({
    simTime,
    timeline,
    timelineId,
    timelineStartMs,
    timelineEndMs,
    newsAnchorMs,
    simStarted,
    isRunning: props.isRunning,
    initialBalance,
    restored,
    market,
    audio,
    showToast,
    onEndSimulation: props.onEndSimulation,
  });

  const { prices, realAnchor, frozenAnchor, setFrozenAnchor, frozenAnchorRef, realAnchorRef, simStartedRef } = market;
  const settlementStartedRef = account.settlementStartedRef;
  const { selectedPair } = account;

  // 迷你走势图
  const miniChartData = useMemo(() => {
    const chartAnchor = timeline.id === 'current' && anchorEnabled
      ? (simStarted ? frozenAnchor : realAnchor)
      : null;
    const anchorRate = chartAnchor
      ? getRealRateForPair(selectedPair, chartAnchor.rates)
      : null;
    return generatePriceSeriesTimeline(selectedPair, 30, simTime, timeline, anchorRate);
  }, [selectedPair, simTime, timeline, realAnchor, frozenAnchor, simStarted, anchorEnabled]);
  const miniFirst = miniChartData[0]?.value ?? 0;
  const miniLast = miniChartData.at(-1)?.value ?? 0;
  const miniTrend: 'up' | 'down' | 'flat' =
    miniLast > miniFirst ? 'up' : miniLast < miniFirst ? 'down' : 'flat';

  const { account: accountState, resetSimulationState } = account;
  const profitPct = ((accountState.equity - accountState.initialBalance) / accountState.initialBalance) * 100;

  const handleStartSimulation = () => {
    const plan = resolveSimulationStart({
      simTime,
      timelineId,
      timelineStartMs,
      timelineEndMs,
      settled: account.settlementStartedRef.current,
      now: new Date(),
    });
    if (plan.restart) {
      const anchor = anchorEnabled ? realAnchorRef.current : null;
      frozenAnchorRef.current = anchor;
      setFrozenAnchor(anchor);
      onTimelineChange(timelineId);
      resetSimulationState(plan.startTime, timeline);
    }
    if (!simStarted) {
      const anchor = anchorEnabled ? realAnchorRef.current : null;
      frozenAnchorRef.current = anchor;
      setFrozenAnchor(anchor);
      simStartedRef.current = true;
      account.setStartTimes(plan.startTime);
    }
    onStartSimulation(plan.startTime);
    if (audio.musicEnabled && !audio.musicPlaying) {
      audio.playMusic(audio.currentMusicId);
    }
  };

  // 到达终点：直接跳到时间线末尾并结束
  const handleSkipToEnd = () => {
    onSkipToEnd?.();
  };

  const handleNewSimulation = () => {
    const startTime = timelineId === 'current'
      ? new Date(Date.now() - 7 * 86400000)
      : new Date(timelineStartMs);
    const anchor = anchorEnabled ? realAnchorRef.current : null;
    frozenAnchorRef.current = anchor;
    setFrozenAnchor(anchor);
    simStartedRef.current = false;
    onTimelineChange(timelineId);
    resetSimulationState(startTime, timeline);
    showToast('success', '新一轮模拟已重置，可以重新开始');
  };

  return {
    // 数据
    account: accountState,
    positions: account.positions,
    history: account.history,
    loans: account.loans,
    equityEvents: account.equityEvents,
    frozenAnchor,
    getEquityCurve: account.getEquityCurve,
    settlementStartedRef,
    loanSummary: account.loanSummary,
    loanAmount: account.loanAmount,
    loanRate: account.loanRate,
    reports: account.reports,
    currentReport: account.currentReport,
    timelineEnded: account.timelineEnded,
    displayedNews: account.displayedNews,
    timeline,
    selectedPair,
    selectedPairSymbol: account.selectedPairSymbol,
    direction: account.direction,
    amount: account.amount,
    activeTab: account.activeTab,
    prices,
    currentPrice: account.currentPrice,
    availableBalance: account.availableBalance,
    orderNotionalUsd: account.orderNotionalUsd,
    allInBaseAmount: account.allInBaseAmount,
    miniChartData,
    miniTrend,
    profitPct,
    // 标签/走势使用当前生效锚点：未开跑用实时锚点，开跑后用冻结锚点
    realAnchor: simStarted ? frozenAnchor : realAnchor,
    anchorEnabled,
    toast,
    moodToast: audio.moodToast,
    // 交互状态
    showLoanDialog: account.showLoanDialog,
    setShowLoanDialog: account.setShowLoanDialog,
    showAllInConfirm: account.showAllInConfirm,
    setShowAllInConfirm: account.setShowAllInConfirm,
    reportDialogOpen: account.reportDialogOpen,
    setReportDialogOpen: account.setReportDialogOpen,
    setCurrentReport: account.setCurrentReport,
    musicPlaying: audio.musicPlaying,
    musicEnabled: audio.musicEnabled,
    showMusicPanel: audio.showMusicPanel,
    setShowMusicPanel: audio.setShowMusicPanel,
    currentMusicId: audio.currentMusicId,
    currentTrack: audio.currentTrack,
    volume: audio.volume,
    setVolume: audio.setVolume,
    setSelectedPairSymbol: account.setSelectedPairSymbol,
    setDirection: account.setDirection,
    setAmount: account.setAmount,
    setActiveTab: account.setActiveTab,
    setLoanAmount: account.setLoanAmount,
    // 动作
    handleApplyLoan: account.handleApplyLoan,
    handleRepayAllLoans: account.handleRepayAllLoans,
    handleSubmitOrder: account.handleSubmitOrder,
    handleAllInBuy: account.handleAllInBuy,
    handleAllInSell: account.handleAllInSell,
    handleClosePosition: account.handleClosePosition,
    handleEndSimulation: account.handleEndSimulation,
    handleStartSimulation,
    handleSkipToEnd,
    handleNewSimulation,
    handleMusicToggle: audio.handleMusicToggle,
    handleMusicChange: audio.handleMusicChange,
  };
}

export type ForexSimulationController = ReturnType<typeof useForexSimulation>;
