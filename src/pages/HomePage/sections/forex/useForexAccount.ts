import { useState, useEffect, useRef, useMemo, useCallback, type FormEvent } from 'react';
import {
  FOREX_PAIRS,
  getInitialAccount,
  createLoan,
  calculateFloatingPnL,
  calculatePositionNotionalUsd,
  accruedLoanInterest,
  generateReport,
  type IAccount,
  type IPosition,
  type IClosedTrade,
  type ITimeline,
  type ISimulationReport,
  type IEquityEvent,
  type EquityPoint,
  type ILoan,
  type ITimeNews,
} from '@/data/forex-trading';
import { formatDateTime, formatSignedUsd } from './format';
import { settleAccountAtTime } from './settle';
import { applyClosedTrades, buildClosedTrades } from './close-position';
import {
  loadPersistedReports,
  mergeReports,
  savePersistedReports,
  type PersistedSimulation,
} from '../../simulation-persistence';
import type { ForexMarketState } from './useForexMarket';
import type { ForexAudioState } from './useForexAudio';

interface UseForexAccountArgs {
  simTime: Date;
  timeline: ITimeline;
  timelineId: string;
  timelineStartMs: number;
  timelineEndMs: number;
  newsAnchorMs?: number;
  simStarted: boolean;
  isRunning: boolean;
  initialBalance: number;
  restored: PersistedSimulation | null;
  market: ForexMarketState;
  audio: ForexAudioState;
  showToast: (type: 'success' | 'error', msg: string) => void;
  onEndSimulation: () => void;
}

/**
 * 交易账本：账户、持仓、历史、贷款、订单、新闻、结算与爆仓。
 * 价格来自 useForexMarket，音乐来自 useForexAudio，本 hook 不自己取价。
 */
export function useForexAccount({
  simTime,
  timeline,
  timelineId,
  timelineStartMs,
  timelineEndMs,
  newsAnchorMs,
  simStarted,
  isRunning,
  initialBalance,
  restored,
  market,
  audio,
  showToast,
  onEndSimulation,
}: UseForexAccountArgs) {
  const restoredFx = restored?.fx;
  const restoredSim = restored?.sim;
  const { priceAt, prices, setPrices, lastTickRef, simStartedRef } = market;
  const { stopMusic } = audio;

  const [account, setAccount] = useState<IAccount>(
    () => restoredFx?.account ?? getInitialAccount(initialBalance),
  );
  const [positions, setPositions] = useState<IPosition[]>(() => restoredFx?.positions ?? []);
  const [history, setHistory] = useState<IClosedTrade[]>(() => restoredFx?.history ?? []);

  // 贷款
  const [loans, setLoans] = useState<ILoan[]>(() => restoredFx?.loans ?? []);
  const [equityEvents, setEquityEvents] = useState<IEquityEvent[]>(
    () => restoredFx?.equityEvents ?? [],
  );
  const [loanAmount, setLoanAmount] = useState('5000');
  const [loanRate] = useState(0.08); // 固定 8% 利率
  const [showLoanDialog, setShowLoanDialog] = useState(false);

  // 新闻
  const [displayedNews, setDisplayedNews] = useState<ITimeNews[]>([]);
  const shownNewsRef = useRef<Set<string>>(new Set());

  const [selectedPairSymbol, setSelectedPairSymbol] = useState('EUR/USD');
  const [direction, setDirection] = useState<'buy' | 'sell'>('buy');
  const [amount, setAmount] = useState('1000');
  const [activeTab, setActiveTab] = useState<'positions' | 'history' | 'reports'>('positions');

  // 结算报告（快照恢复 + 跨会话 localStorage 历史合并去重）
  const [reports, setReports] = useState<ISimulationReport[]>(() =>
    mergeReports(restoredFx?.reports ?? [], loadPersistedReports()),
  );
  const [reportDialogOpen, setReportDialogOpen] = useState(false);
  const [currentReport, setCurrentReport] = useState<ISimulationReport | null>(null);
  const [timelineEnded, setTimelineEnded] = useState(false);
  const simStartRef = useRef<Date>(
    restoredSim?.simStartTimeMs ? new Date(restoredSim.simStartTimeMs) : new Date(),
  );
  const realStartRef = useRef<Date>(new Date());

  // 爆仓/结算检测：刷新恢复时按快照里的已结算标记初始化，避免已结算的账户被继续跑
  const settlementStartedRef = useRef(Boolean(restoredSim?.settled));

  // 战报持久化：localStorage 保留最近 50 份，关闭标签页后仍可回看
  useEffect(() => {
    savePersistedReports(reports);
  }, [reports]);

  const equityCurveRef = useRef<EquityPoint[]>(restoredFx?.equityCurve ?? []);
  const getEquityCurve = useCallback(() => equityCurveRef.current, []);
  const setStartTimes = useCallback((startTime: Date | number) => {
    simStartRef.current = new Date(startTime);
    realStartRef.current = new Date();
  }, []);
  const skipResetRef = useRef(Boolean(restoredFx));

  const selectedPair = useMemo(
    () => FOREX_PAIRS.find((p) => p.symbol === selectedPairSymbol) ?? FOREX_PAIRS[0],
    [selectedPairSymbol],
  );

  const reservedNotionalUsd = useMemo(
    () => positions.reduce(
      (total, position) => total + calculatePositionNotionalUsd(
        position.amount,
        position.openPrice,
        position.pair,
      ),
      0,
    ),
    [positions],
  );
  const availableBalance = account.balance - reservedNotionalUsd;
  const orderAmount = parseFloat(amount);
  const currentPrice = prices[selectedPair.symbol] ?? selectedPair.basePrice;
  const orderNotionalUsd =
    Number.isFinite(orderAmount) && orderAmount > 0 &&
    Number.isFinite(currentPrice) && currentPrice > 0
      ? calculatePositionNotionalUsd(orderAmount, currentPrice, selectedPair)
      : 0;
  const allInBaseAmount =
    Number.isFinite(availableBalance) && availableBalance > 0 &&
    Number.isFinite(currentPrice) && currentPrice > 0
      ? selectedPair.base === 'USD'
        ? availableBalance
        : availableBalance / currentPrice
      : 0;

  const resetSimulationState = useCallback((startTime: Date, resetTimeline: ITimeline) => {
    stopMusic();
    const init: Record<string, number> = {};
    FOREX_PAIRS.forEach((pair) => {
      init[pair.symbol] = priceAt(pair, startTime, resetTimeline);
    });
    setPrices(init);
    lastTickRef.current = startTime.getTime();
    simStartRef.current = new Date(startTime);
    realStartRef.current = new Date();
    shownNewsRef.current = new Set();
    setDisplayedNews([]);
    setLoans([]);
    setEquityEvents([]);
    setAccount(getInitialAccount(initialBalance));
    setPositions([]);
    setHistory([]);
    equityCurveRef.current = [{ t: startTime.getTime(), equity: initialBalance }];
    settlementStartedRef.current = false;
    setTimelineEnded(false);
    setCurrentReport(null);
    setReportDialogOpen(false);
    setActiveTab('positions');
  }, [initialBalance, stopMusic, priceAt, setPrices, lastTickRef]);

  useEffect(() => {
    // 刷新恢复时保留 sessionStorage 快照，不要用初始 simTime 再重置一次
    if (skipResetRef.current) {
      skipResetRef.current = false;
      return;
    }
    resetSimulationState(simTime, timeline);
  }, [timeline, resetSimulationState]); // eslint-disable-line react-hooks/exhaustive-deps

  // 贷款总览：应还总额按模拟时间累计利息（最低 1 天），与结算口径一致
  const loanSummary = useMemo(() => {
    const totalPrincipal = loans.reduce((s, l) => s + l.principal, 0);
    const totalRepay = loans.reduce(
      (s, l) => s + l.principal + accruedLoanInterest(l, simTime.getTime()),
      0,
    );
    return { totalPrincipal, totalRepay, count: loans.length };
  }, [loans, simTime]);

  // 新闻触发：根据当前模拟时间检测新的新闻（dayOffset 相对于本次模拟起点）
  useEffect(() => {
    if (!simStarted || !isRunning) return;
    if (!timeline.news || timeline.news.length === 0) return;

    const anchorMs = newsAnchorMs ?? timelineStartMs;
    const dayOffset = (simTime.getTime() - anchorMs) / 86400000;

    const newOnes = timeline.news.filter(
      (n) => n.dayOffset <= dayOffset && !shownNewsRef.current.has(n.id),
    );

    if (newOnes.length > 0) {
      newOnes.forEach((n) => shownNewsRef.current.add(n.id));
      setDisplayedNews((prev) => [...newOnes, ...prev].slice(0, 5));
    }
  }, [simTime, timeline, timelineStartMs, newsAnchorMs, simStarted, isRunning]);

  // 申请虚拟银行贷款
  const handleApplyLoan = () => {
    const amt = parseFloat(loanAmount);
    if (!Number.isFinite(amt) || amt < 100) {
      showToast('error', '请输入有效的贷款金额（最低 $100）');
      return;
    }
    if (amt > 100000 || loanSummary.totalPrincipal + amt > 100000) {
      showToast('error', '累计贷款上限 $100,000');
      return;
    }
    const loan = createLoan(amt, loanRate, simTime);
    setLoans((prev) => [...prev, loan]);
    // 本金同时增加余额和债务，不计入盈利，也不改变净值。
    setAccount((prev) => {
      const balance = +(prev.balance + amt).toFixed(2);
      const debt = +(prev.debt + amt).toFixed(2);
      return {
        ...prev,
        balance,
        debt,
        equity: +(balance + prev.floatingPnL - debt).toFixed(2),
      };
    });
    setShowLoanDialog(false);
    showToast('success', `已获得 $${amt.toLocaleString()} 虚拟银行贷款`);
  };

  const handleRepayAllLoans = () => {
    if (loans.length === 0) {
      showToast('success', '当前没有待归还贷款');
      return;
    }
    if (!Number.isFinite(loanSummary.totalRepay) || loanSummary.totalRepay <= 0) {
      showToast('error', '贷款应还金额无效');
      return;
    }
    if (availableBalance < loanSummary.totalRepay) {
      showToast('error', `可用余额不足，归还全部贷款需要 $${loanSummary.totalRepay.toFixed(2)}`);
      return;
    }

    setEquityEvents((prev) => [...prev, {
      time: formatDateTime(simTime),
      amount: +(loanSummary.totalPrincipal - loanSummary.totalRepay).toFixed(2),
    }]);
    setLoans([]);
    setAccount((prev) => {
      const balance = +(prev.balance - loanSummary.totalRepay).toFixed(2);
      return {
        ...prev,
        balance,
        debt: 0,
        equity: +(balance + prev.floatingPnL).toFixed(2),
      };
    });
    showToast('success', `已归还全部贷款，共支付 $${loanSummary.totalRepay.toFixed(2)}`);
  };

  const handleSubmitOrder = (e: FormEvent) => {
    e.preventDefault();
    if (!simStarted) {
      showToast('error', '请先点击「开始模拟」再进行交易');
      return;
    }
    const numAmount = parseFloat(amount);
    if (!Number.isFinite(numAmount) || numAmount <= 0) {
      showToast('error', '请输入有效的交易金额');
      return;
    }

    const price = prices[selectedPair.symbol] ?? selectedPair.basePrice;
    if (!Number.isFinite(price) || price <= 0) {
      showToast('error', '当前价格无效，无法下单');
      return;
    }
    const decimals = selectedPair.pip >= 0.01 ? 2 : 4;
    const openPrice = +price.toFixed(decimals);
    const notionalUsd = calculatePositionNotionalUsd(numAmount, openPrice, selectedPair);
    if (!Number.isFinite(notionalUsd) || notionalUsd <= 0) {
      showToast('error', '交易名义价值无效');
      return;
    }
    if (
      !Number.isFinite(availableBalance) ||
      availableBalance <= 0 ||
      notionalUsd > availableBalance + 1e-9
    ) {
      showToast('error', '可用余额不足，请减少交易金额');
      return;
    }

    const newPosition: IPosition = {
      id: `pos-${Date.now()}`,
      pair: selectedPair,
      direction,
      amount: numAmount,
      openPrice,
      currentPrice: openPrice,
      openTime: formatDateTime(simTime),
      floatingPnL: 0,
    };

    setPositions((prev) => [...prev, newPosition]);
    showToast('success', `已${direction === 'buy' ? '买入' : '卖出'} ${numAmount} ${selectedPair.base}`);
    setAmount('1000');
  };

  // 梭哈确认弹窗
  const [showAllInConfirm, setShowAllInConfirm] = useState(false);

  // 梭哈全仓买入：用全部可用余额买入当前货币对
  const handleAllInBuy = () => {
    if (!simStarted) {
      showToast('error', '请先点击「开始模拟」再进行交易');
      return;
    }
    const price = prices[selectedPair.symbol] ?? selectedPair.basePrice;
    if (!Number.isFinite(price) || price <= 0) {
      setShowAllInConfirm(false);
      showToast('error', '当前价格无效，无法下单');
      return;
    }
    const decimals = selectedPair.pip >= 0.01 ? 2 : 4;
    const openPrice = +price.toFixed(decimals);
    const baseAmount = selectedPair.base === 'USD'
      ? availableBalance
      : availableBalance / openPrice;
    if (!Number.isFinite(baseAmount) || baseAmount <= 0) {
      setShowAllInConfirm(false);
      showToast('error', '可用余额不足');
      return;
    }
    const notionalUsd = calculatePositionNotionalUsd(baseAmount, openPrice, selectedPair);
    if (
      !Number.isFinite(notionalUsd) ||
      notionalUsd <= 0 ||
      !Number.isFinite(availableBalance) ||
      availableBalance <= 0 ||
      notionalUsd > availableBalance + 1e-9
    ) {
      setShowAllInConfirm(false);
      showToast('error', '可用余额不足');
      return;
    }
    const newPosition: IPosition = {
      id: `pos-${Date.now()}`,
      pair: selectedPair,
      direction: 'buy',
      amount: baseAmount,
      openPrice,
      currentPrice: openPrice,
      openTime: formatDateTime(simTime),
      floatingPnL: 0,
    };
    setPositions((prev) => [...prev, newPosition]);
    showToast('success', `梭哈成功：已买入 ${baseAmount.toFixed(2)} ${selectedPair.base}`);
    setShowAllInConfirm(false);
  };

  // 梭哈全部平仓：平掉所有当前持仓
  const handleAllInSell = () => {
    if (!simStarted) {
      showToast('error', '请先点击「开始模拟」再进行交易');
      return;
    }
    if (positions.length === 0) {
      setShowAllInConfirm(false);
      showToast('success', '当前没有持仓');
      return;
    }
    const closeTime = formatDateTime(simTime);
    const closed = buildClosedTrades(positions, closeTime);
    const totalPnL = +closed.reduce((total, trade) => total + trade.pnl, 0).toFixed(2);
    setPositions([]);
    setHistory((prev) => [...closed, ...prev]);
    setAccount((prev) => applyClosedTrades(prev, closed, 0));
    const pnlText = formatSignedUsd(totalPnL);
    showToast(totalPnL >= 0 ? 'success' : 'error', `全部平仓完成，累计盈亏 ${pnlText}`);
    setShowAllInConfirm(false);
  };

  const handleClosePosition = (posId: string) => {
    const pos = positions.find((p) => p.id === posId);
    if (!pos) return;

    const closeTime = formatDateTime(simTime);
    const [closed] = buildClosedTrades([pos], closeTime);
    const pnl = closed.pnl;
    setPositions((prev) => prev.filter((p) => p.id !== posId));
    setHistory((prev) => [closed, ...prev]);
    setAccount((prev) => applyClosedTrades(prev, [closed], prev.floatingPnL - closed.pnl));

    const pnlText = formatSignedUsd(pnl);
    showToast(pnl >= 0 ? 'success' : 'error', `已平仓，盈亏 ${pnlText}`);
  };

  const handleEndSimulation = () => {
    endSimulation('manual');
  };

  const endSimulation = (reason: 'manual' | 'margin_call' | 'timeline_end') => {
    if (settlementStartedRef.current) return;
    settlementStartedRef.current = true;
    const settlement = settleAccountAtTime(
      account,
      positions,
      history,
      simTime,
      timeline,
      priceAt,
      loans,
    );
    equityCurveRef.current.push({ t: simTime.getTime(), equity: settlement.account.equity });
    if (equityCurveRef.current.length > 2000) {
      equityCurveRef.current = equityCurveRef.current.slice(-2000);
    }
    const report = generateReport(
      settlement.account,
      settlement.history,
      realStartRef.current,
      new Date(),
      simStartRef.current,
      simTime,
      timeline,
      reason,
      equityEvents,
      equityCurveRef.current,
    );

    setAccount(settlement.account);
    setPositions([]);
    setHistory(settlement.history);
    setCurrentReport(report);
    setReports((prev) => [report, ...prev]);
    setReportDialogOpen(true);
    setTimelineEnded(reason === 'timeline_end');

    if (reason === 'margin_call') {
      showToast('error', '账户已爆仓，所有持仓已按结算价格强制平仓');
    } else if (reason === 'timeline_end' && timeline.id !== 'current') {
      showToast('success', `${timeline.name} 已结束，回到现实吧！`);
    }
    onEndSimulation();
    simStartedRef.current = false;
    stopMusic();
  };

  // 持仓浮动盈亏 + 爆仓检测
  useEffect(() => {
    if (positions.length === 0) return;

    let totalFloating = 0;
    const updated = positions.map((pos) => {
      const current = prices[pos.pair.symbol] ?? pos.currentPrice;
      const pnl = calculateFloatingPnL(
        pos.direction,
        pos.amount,
        pos.openPrice,
        current,
        pos.pair,
      );
      totalFloating += pnl;
      return { ...pos, currentPrice: current, floatingPnL: pnl };
    });

    const newEquity = account.balance + totalFloating - account.debt;
    const lastPoint = equityCurveRef.current.at(-1);
    const changed =
      !lastPoint ||
      Math.abs(newEquity - lastPoint.equity) / Math.max(1, Math.abs(lastPoint.equity)) >= 0.002 ||
      simTime.getTime() - lastPoint.t >= 3600000;
    if (changed) {
      equityCurveRef.current.push({ t: simTime.getTime(), equity: newEquity });
      if (equityCurveRef.current.length > 2000) {
        equityCurveRef.current = equityCurveRef.current.slice(-2000);
      }
    }

    // 爆仓检测：净值 ≤ 初始资金的 10% 且有持仓，统一在结算时按终价平仓。
    if (newEquity <= account.initialBalance * 0.1 && !settlementStartedRef.current) {
      endSimulation('margin_call');
      return;
    }

    setPositions(updated);
    setAccount((prev) => ({
      ...prev,
      floatingPnL: +totalFloating.toFixed(2),
      equity: +newEquity.toFixed(2),
    }));
  }, [prices]); // eslint-disable-line react-hooks/exhaustive-deps

  // 时间线结束检测：到达末尾自动结束模拟
  useEffect(() => {
    if (!simStarted || !isRunning || timelineEnded) return;
    if (simTime.getTime() >= timelineEndMs) {
      endSimulation('timeline_end');
    }
  }, [simTime, timelineEndMs, simStarted, isRunning, timelineEnded]); // eslint-disable-line react-hooks/exhaustive-deps

  return {
    account,
    positions,
    history,
    loans,
    equityEvents,
    loanSummary,
    loanAmount,
    setLoanAmount,
    loanRate,
    showLoanDialog,
    setShowLoanDialog,
    reports,
    currentReport,
    setCurrentReport,
    reportDialogOpen,
    setReportDialogOpen,
    timelineEnded,
    displayedNews,
    equityCurveRef,
    getEquityCurve,
    setStartTimes,
    settlementStartedRef,
    selectedPair,
    selectedPairSymbol,
    setSelectedPairSymbol,
    direction,
    setDirection,
    amount,
    setAmount,
    activeTab,
    setActiveTab,
    availableBalance,
    currentPrice,
    orderNotionalUsd,
    allInBaseAmount,
    showAllInConfirm,
    setShowAllInConfirm,
    resetSimulationState,
    handleApplyLoan,
    handleRepayAllLoans,
    handleSubmitOrder,
    handleAllInBuy,
    handleAllInSell,
    handleClosePosition,
    handleEndSimulation,
    timelineId,
  };
}

export type ForexAccountState = ReturnType<typeof useForexAccount>;
