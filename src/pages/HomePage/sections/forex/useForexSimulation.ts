import { useState, useEffect, useMemo, useRef, useCallback, type FormEvent } from 'react';
import {
  FOREX_PAIRS,
  TIMELINES,
  MUSIC_TRACKS,
  getInitialAccount,
  createLoan,
  calculateFloatingPnL,
  calculatePositionNotionalUsd,
  accruedLoanInterest,
  getPriceAtTimeAnchored,
  generatePriceSeriesTimeline,
  getRealRateForPair,
  generateReport,
  type IAccount,
  type IForexPair,
  type IPosition,
  type IClosedTrade,
  type ITimeline,
  type ISimulationReport,
  type IEquityEvent,
  type EquityPoint,
  type ILoan,
  type ITimeNews,
} from '@/data/forex-trading';
import { useFxRealRates, type FxRealRateAnchor } from '@/hooks/useFxRealRates';
import { formatDateTime, formatSignedUsd } from './format';
import { settleAccountAtTime } from './settle';
import { resolveSimulationStart } from './start-simulation';
import { loadSimulationSnapshot } from '../../simulation-persistence';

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
 * FX 模拟交易的全部状态与副作用（账户、持仓、贷款、音乐、新闻推送、结算、真实汇率锚点）。
 * 视图组件只负责渲染，避免把交易状态机与 1000+ 行 JSX 混在一个文件里。
 */
export function useForexSimulation({
  simTime,
  isRunning,
  timelineId,
  timelineStartMs,
  timelineEndMs,
  newsAnchorMs,
  simStarted,
  initialBalance,
  anchorEnabled = true,
  onTimelineChange,
  onStartSimulation,
  onEndSimulation,
  onSkipToEnd,
}: ForexSimulationProps) {
  const restored = useMemo(() => loadSimulationSnapshot(), []);
  const restoredSim = restored?.sim;
  const restoredFx = restored?.fx;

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

  const timeline = useMemo(
    () => TIMELINES.find((t) => t.id === timelineId) ?? TIMELINES[0],
    [timelineId],
  );

  // FX 模拟「当前时间线」锚定真实汇率快照；历史时间线保持模拟基准
  const realAnchor = useFxRealRates(timelineId === 'current' && anchorEnabled);
  const realAnchorRef = useRef(realAnchor);
  useEffect(() => {
    realAnchorRef.current = realAnchor;
  }, [realAnchor]);
  // 开跑时冻结锚点：运行中不再跟随 realAnchor 变化，避免持仓报价在下一 tick 被重锚
  const [frozenAnchor, setFrozenAnchor] = useState<FxRealRateAnchor | null>(
    () => restoredFx?.frozenAnchor ?? null,
  );
  const frozenAnchorRef = useRef<FxRealRateAnchor | null>(null);
  const simStartedRef = useRef(simStarted);
  const anchorEnabledRef = useRef(anchorEnabled);
  const equityCurveRef = useRef<EquityPoint[]>(restoredFx?.equityCurve ?? []);
  const getEquityCurve = useCallback(() => equityCurveRef.current, []);
  const skipResetRef = useRef(Boolean(restoredFx));
  useEffect(() => {
    frozenAnchorRef.current = frozenAnchor;
  }, [frozenAnchor]);
  useEffect(() => {
    simStartedRef.current = simStarted;
  }, [simStarted]);
  useEffect(() => {
    anchorEnabledRef.current = anchorEnabled;
  }, [anchorEnabled]);
  /** 统一取价入口：未开跑用实时锚点，开跑后用冻结锚点；历史时间线用模拟基准 */
  const priceAt = useCallback((pair: IForexPair, time: Date, tl: ITimeline) => {
    const anchor = tl.id === 'current' && anchorEnabledRef.current
      ? (simStartedRef.current ? frozenAnchorRef.current : realAnchorRef.current)
      : null;
    const realRate = anchor ? getRealRateForPair(pair, anchor.rates) : null;
    return getPriceAtTimeAnchored(pair, time, tl, realRate);
  }, []);

  const [prices, setPrices] = useState<Record<string, number>>(() => {
    const init: Record<string, number> = {};
    const tl = TIMELINES.find((t) => t.id === timelineId) ?? TIMELINES[0];
    const restoredAnchor = restoredSim?.simStarted ? restoredFx?.frozenAnchor : null;
    FOREX_PAIRS.forEach((p) => {
      const realRate = restoredAnchor ? getRealRateForPair(p, restoredAnchor.rates) : null;
      init[p.symbol] = getPriceAtTimeAnchored(p, simTime, tl, realRate);
    });
    return init;
  });

  const [toast, setToast] = useState<{ type: 'success' | 'error'; msg: string } | null>(null);
  const lastTickRef = useRef<number>(simTime.getTime());

  // 真实汇率锚点到达后，同步刷新未开始模拟时的当前报价与走势
  /* eslint-disable react-hooks/set-state-in-effect -- 外部真实锚点到达后同步当前时间线报价。 */
  useEffect(() => {
    if (!anchorEnabled || !realAnchor || timelineId !== 'current' || simStarted) return;
    const init: Record<string, number> = {};
    FOREX_PAIRS.forEach((p) => {
      init[p.symbol] = getPriceAtTimeAnchored(
        p,
        simTime,
        timeline,
        getRealRateForPair(p, realAnchor.rates),
      );
    });
    lastTickRef.current = simTime.getTime();
    setPrices(init);
  }, [realAnchor, timelineId, simStarted]); // eslint-disable-line react-hooks/exhaustive-deps

  // 结算报告
  const [reports, setReports] = useState<ISimulationReport[]>(() => restoredFx?.reports ?? []);
  const [reportDialogOpen, setReportDialogOpen] = useState(false);
  const [currentReport, setCurrentReport] = useState<ISimulationReport | null>(null);
  const [timelineEnded, setTimelineEnded] = useState(false);
  const simStartRef = useRef<Date>(
    restoredSim?.simStartTimeMs ? new Date(restoredSim.simStartTimeMs) : new Date(),
  );
  const realStartRef = useRef<Date>(new Date());

  // 爆仓检测
  const settlementStartedRef = useRef(false);

  // 音乐
  const [musicPlaying, setMusicPlaying] = useState(false);
  const [volume, setVolume] = useState(0.3);
  const [musicEnabled, setMusicEnabled] = useState(false);
  const [currentMusicId, setCurrentMusicId] = useState('ambient');
  const [showMusicPanel, setShowMusicPanel] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  // 时间线切换氛围提示
  const [moodToast, setMoodToast] = useState<{ text: string; musicName?: string; musicStyle?: string } | null>(null);

  const selectedPair = useMemo(
    () => FOREX_PAIRS.find((p) => p.symbol === selectedPairSymbol) ?? FOREX_PAIRS[0],
    [selectedPairSymbol],
  );

  const currentPrice = prices[selectedPair.symbol] ?? selectedPair.basePrice;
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

  // 停止音乐并清理 audio
  const stopMusic = useCallback(() => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
    setMusicPlaying(false);
  }, []);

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
  }, [initialBalance, stopMusic, priceAt]);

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

  // 价格随模拟时间推进而波动
  useEffect(() => {
    const timeDiff = simTime.getTime() - lastTickRef.current;
    if (Math.abs(timeDiff) < 1000) return;
    lastTickRef.current = simTime.getTime();

    setPrices((prev) => {
      const next = { ...prev };
      FOREX_PAIRS.forEach((pair) => {
        next[pair.symbol] = priceAt(pair, simTime, timeline);
      });
      return next;
    });
  }, [simTime, timeline, priceAt]);

  // 音乐音量控制
  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.volume = volume;
    }
  }, [volume]);

  // 当前曲目
  const currentTrack = useMemo(
    () => MUSIC_TRACKS.find((t) => t.id === currentMusicId) ?? MUSIC_TRACKS[0],
    [currentMusicId],
  );

  // 连续 toast 时重置计时器，且卸载时清理，避免对已卸载组件 setState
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

  // 播放指定曲目
  const playMusic = useCallback((trackId: string) => {
    const track = MUSIC_TRACKS.find((t) => t.id === trackId);
    if (!track) return;

    if (audioRef.current && currentMusicId === trackId && musicPlaying) {
      return; // 已经在播放同一首
    }

    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }

    const audio = new Audio(track.url);
    audio.loop = true;
    audio.volume = volume;
    audioRef.current = audio;

    audio
      .play()
      .then(() => {
        if (audioRef.current !== audio) return;
        setMusicPlaying(true);
        setMusicEnabled(true);
        setCurrentMusicId(trackId);
      })
      .catch(() => {
        if (audioRef.current !== audio) return;
        setMusicPlaying(false);
        showToast('error', '音乐播放失败，请稍后重试');
      });
  }, [currentMusicId, musicPlaying, volume, showToast]);

  const handleMusicToggle = () => {
    if (!audioRef.current) {
      setMusicEnabled(true);
      playMusic(currentMusicId);
      return;
    }

    if (musicPlaying) {
      audioRef.current.pause();
      setMusicPlaying(false);
      setMusicEnabled(false);
    } else {
      const audio = audioRef.current;
      setMusicEnabled(true);
      audio
        .play()
        .then(() => {
          if (audioRef.current === audio) setMusicPlaying(true);
        })
        .catch(() => {
          if (audioRef.current === audio) showToast('error', '音乐播放失败，请稍后重试');
        });
    }
  };

  // 切换音乐曲目
  const handleMusicChange = (trackId: string) => {
    if (trackId === currentMusicId) return;
    if (musicPlaying) {
      playMusic(trackId);
    } else {
      setCurrentMusicId(trackId);
    }
  };

  // 时间线切换时只显示氛围提示并更新曲目选择，音乐仅在用户交互后播放。
  /* eslint-disable react-hooks/set-state-in-effect -- 时间线变化时同步氛围提示和曲目选择。 */
  useEffect(() => {
    if (!timeline) return;

    const track = MUSIC_TRACKS.find((t) => t.id === timeline.musicId);
    setMoodToast({
      text: timeline.musicMoodText,
      musicName: track?.name,
      musicStyle: track?.style,
    });

    // 3 秒后自动隐藏
    const t = window.setTimeout(() => setMoodToast(null), 3500);

    if (timeline.musicId !== currentMusicId) {
      setCurrentMusicId(timeline.musicId);
      if (musicPlaying) playMusic(timeline.musicId);
    }

    return () => window.clearTimeout(t);
  }, [timelineId]); // eslint-disable-line react-hooks/exhaustive-deps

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
    const closedList: IClosedTrade[] = positions.map((pos) => ({
      ...pos,
      closePrice: pos.currentPrice,
      pnl: +pos.floatingPnL.toFixed(2),
      closeTime: formatDateTime(simTime),
    }));
    const totalPnL = closedList.reduce((total, trade) => total + trade.pnl, 0);
    setPositions([]);
    setHistory((prev) => [...closedList, ...prev]);
    setAccount((prev) => {
      const newBalance = +(prev.balance + totalPnL).toFixed(2);
      const newRealized = +(prev.realizedPnL + totalPnL).toFixed(2);
      return {
        ...prev,
        balance: newBalance,
        realizedPnL: newRealized,
        floatingPnL: 0,
        equity: +(newBalance - prev.debt).toFixed(2),
      };
    });
    const pnlText = formatSignedUsd(totalPnL);
    showToast(totalPnL >= 0 ? 'success' : 'error', `全部平仓完成，累计盈亏 ${pnlText}`);
    setShowAllInConfirm(false);
  };

  const handleClosePosition = (posId: string) => {
    const pos = positions.find((p) => p.id === posId);
    if (!pos) return;

    const pnl = +pos.floatingPnL.toFixed(2);
    const closed: IClosedTrade = {
      ...pos,
      closePrice: pos.currentPrice,
      pnl,
      closeTime: formatDateTime(simTime),
    };

    setPositions((prev) => prev.filter((p) => p.id !== posId));
    setHistory((prev) => [closed, ...prev]);
    setAccount((prev) => {
      const newBalance = +(prev.balance + pnl).toFixed(2);
      const newRealized = +(prev.realizedPnL + pnl).toFixed(2);
      const remainingFloating = prev.floatingPnL - pnl;
      return {
        ...prev,
        balance: newBalance,
        realizedPnL: newRealized,
        floatingPnL: remainingFloating,
        equity: +(newBalance + remainingFloating - prev.debt).toFixed(2),
      };
    });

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

  const handleStartSimulation = () => {
    const plan = resolveSimulationStart({
      simTime,
      timelineId,
      timelineStartMs,
      timelineEndMs,
      settled: settlementStartedRef.current,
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
      simStartRef.current = new Date(plan.startTime);
      realStartRef.current = new Date();
    }
    onStartSimulation(plan.startTime);
    if (musicEnabled && !musicPlaying) {
      playMusic(currentMusicId);
    }
  };

  // 切到后台标签页或卸载组件时立即停止音乐，避免离开页面后继续播放。
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.hidden) stopMusic();
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      const audio = audioRef.current;
      if (audio) {
        audio.pause();
        audio.removeAttribute('src');
        audio.load();
      }
      audioRef.current = null;
    };
  }, [stopMusic]);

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

  const profitPct = ((account.equity - account.initialBalance) / account.initialBalance) * 100;

  return {
    // 数据
    account,
    positions,
    history,
    loans,
    equityEvents,
    frozenAnchor,
    getEquityCurve,
    loanSummary,
    loanAmount,
    loanRate,
    reports,
    currentReport,
    timelineEnded,
    displayedNews,
    timeline,
    selectedPair,
    selectedPairSymbol,
    direction,
    amount,
    activeTab,
    prices,
    currentPrice,
    availableBalance,
    orderNotionalUsd,
    allInBaseAmount,
    miniChartData,
    miniTrend,
    profitPct,
    // 标签/走势使用当前生效锚点：未开跑用实时锚点，开跑后用冻结锚点
    realAnchor: simStarted ? frozenAnchor : realAnchor,
    anchorEnabled,
    toast,
    moodToast,
    // 交互状态
    showLoanDialog,
    setShowLoanDialog,
    showAllInConfirm,
    setShowAllInConfirm,
    reportDialogOpen,
    setReportDialogOpen,
    setCurrentReport,
    musicPlaying,
    musicEnabled,
    showMusicPanel,
    setShowMusicPanel,
    currentMusicId,
    currentTrack,
    volume,
    setVolume,
    setSelectedPairSymbol,
    setDirection,
    setAmount,
    setActiveTab,
    setLoanAmount,
    // 动作
    handleApplyLoan,
    handleRepayAllLoans,
    handleSubmitOrder,
    handleAllInBuy,
    handleAllInSell,
    handleClosePosition,
    handleEndSimulation,
    handleStartSimulation,
    handleSkipToEnd,
    handleNewSimulation,
    handleMusicToggle,
    handleMusicChange,
  };
}

export type ForexSimulationController = ReturnType<typeof useForexSimulation>;