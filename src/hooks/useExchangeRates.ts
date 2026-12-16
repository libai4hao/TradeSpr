import { useState, useMemo, useEffect, useRef } from 'react';
import {
  getRatesData,
  fetchRealRateHistoryMatrix,
  type MarketRatesSnapshot,
  type MarketRateDay,
} from '@/services/market';
import { getMarketConfig } from '@/config/market';
import {
  generateMockRateHistory,
  roundRate,
  type IExchangeRate,
} from '@/data/exchange';

export const CURRENCIES = [
  { code: 'USD', name: '美元' },
  { code: 'EUR', name: '欧元' },
  { code: 'JPY', name: '日元' },
  { code: 'GBP', name: '英镑' },
  { code: 'HKD', name: '港币' },
  { code: 'CNY', name: '人民币' },
  { code: 'AUD', name: '澳元' },
  { code: 'CAD', name: '加元' },
];

// 常用货币对（用于列表展示）
export const POPULAR_PAIRS = [
  { base: 'USD', target: 'CNY' },
  { base: 'EUR', target: 'CNY' },
  { base: 'JPY', target: 'CNY' },
  { base: 'GBP', target: 'CNY' },
  { base: 'HKD', target: 'CNY' },
  { base: 'AUD', target: 'CNY' },
];

export type RateHistoryStatus = 'idle' | 'loading' | 'ready' | 'error';

export interface ExchangeRateResult {
  rate: number;
  change: number;
  changePercent: number;
  trend: 'up' | 'down' | 'flat';
  updatedAt: string;
  /** 历史是否就绪（真实源历史未拉到时为 false，change/changePercent 为 0 占位） */
  historyReady: boolean;
}

/** 从逐日全量快照中取出指定货币对的历史（rates 语义：1 单位货币兑 CNY） */
export function historyForPair(
  days: MarketRateDay[],
  baseCurrency: string,
  targetCurrency: string,
): Array<{ date: string; rate: number }> {
  const baseKey = baseCurrency.toLowerCase() as keyof MarketRatesSnapshot['rates'];
  const targetKey = targetCurrency.toLowerCase() as keyof MarketRatesSnapshot['rates'];
  return days
    .filter(({ rates }) => rates[baseKey] > 0 && rates[targetKey] > 0)
    .map(({ date, rates }) => ({ date, rate: roundRate(rates[baseKey] / rates[targetKey]) }));
}

/** 由快照换算任意货币对；涨跌以历史首尾为基准 */
export function deriveRate(
  snapshot: MarketRatesSnapshot,
  history: Array<{ date: string; rate: number }>,
  baseCurrency: string,
  targetCurrency: string,
): ExchangeRateResult {
  const baseKey = baseCurrency.toLowerCase() as keyof MarketRatesSnapshot['rates'];
  const targetKey = targetCurrency.toLowerCase() as keyof MarketRatesSnapshot['rates'];
  const baseRate = snapshot.rates[baseKey];
  const targetRate = snapshot.rates[targetKey];
  const rate = baseRate && targetRate ? baseRate / targetRate : 0;

  const historyReady = history.length >= 2;
  const first = history[0]?.rate;
  const last = history.at(-1)?.rate;
  const change =
    historyReady && first !== undefined && last !== undefined ? roundRate(last - first) : 0;
  const changePercent =
    historyReady && first !== undefined && first > 0
      ? +(((last ?? first) - first) / first * 100).toFixed(2)
      : 0;
  const trend: 'up' | 'down' | 'flat' =
    change > 0 ? 'up' : change < 0 ? 'down' : 'flat';

  return {
    rate: roundRate(rate),
    change,
    changePercent,
    trend,
    updatedAt: snapshot.source === 'real'
      ? snapshot.date
      : `模拟数据 · ${snapshot.fetchedAt.toLocaleTimeString('zh-CN')}`,
    historyReady,
  };
}

/**
 * 汇率模块数据 Hook：真实优先 + 失败降级 mock；逐日全量历史供选中对与常用对各自换算。
 * 真实源历史未就绪时不回退 mock 历史，而是通过 historyStatus + historyReady 明确暴露「加载中/失败」。
 */
export function useExchangeRates(historyDays: number, refreshKey: number) {
  const [baseCurrency, setBaseCurrency] = useState('USD');
  const [targetCurrency, setTargetCurrency] = useState('CNY');
  const [loading, setLoading] = useState(true);
  const [snapshot, setSnapshot] = useState<MarketRatesSnapshot | null>(null);
  const [rateDays, setRateDays] = useState<MarketRateDay[]>([]);
  const [missingDates, setMissingDates] = useState<string[]>([]);
  const [historyStatus, setHistoryStatus] = useState<RateHistoryStatus>('idle');
  const [autoTick, setAutoTick] = useState(0);
  const snapshotRequestIdRef = useRef(0);
  const historyRequestIdRef = useRef(0);
  const snapshotRef = useRef<MarketRatesSnapshot | null>(null);
  const prevRefreshKeyRef = useRef(refreshKey);
  const historyKeyRef = useRef('');

  useEffect(() => {
    snapshotRef.current = snapshot;
  }, [snapshot]);

  // 定时自动刷新：按配置间隔（默认 10 分钟）重新拉取快照，快照变化后历史 effect 会随之刷新
  useEffect(() => {
    const cfg = getMarketConfig();
    const minutes = cfg.refreshIntervalMinutes > 0 ? cfg.refreshIntervalMinutes : 10;
    const timer = window.setInterval(() => setAutoTick((t) => t + 1), minutes * 60 * 1000);
    return () => window.clearInterval(timer);
  }, []);

  // 快照加载：真实优先，失败降级 mock；refreshKey / 定时刷新都会重新拉取。
  /* eslint-disable react-hooks/set-state-in-effect -- 进入加载态需在 effect 内同步置位（同 WeatherSection 模式）。 */
  useEffect(() => {
    const isManualRefresh = prevRefreshKeyRef.current !== refreshKey;
    prevRefreshKeyRef.current = refreshKey;
    const requestId = ++snapshotRequestIdRef.current;
    const controller = new AbortController();
    setLoading(true);

    void getRatesData(controller.signal)
      .then((data) => {
        if (requestId !== snapshotRequestIdRef.current || controller.signal.aborted) return;
        // 定时自动刷新失败时（服务层会降级返回 mock）保留上一次真实快照，不静默把整页切成模拟数据；
        // 仅手动刷新失败才如实降级为 mock。
        if (data.source !== 'real' && !isManualRefresh && snapshotRef.current?.source === 'real') {
          console.warn('[ExchangeSection] 自动刷新失败，保留上一次真实汇率快照');
          setLoading(false);
          return;
        }
        if (data.source !== 'real') {
          historyRequestIdRef.current += 1;
          historyKeyRef.current = '';
          setRateDays([]);
          setMissingDates([]);
          setHistoryStatus('idle');
        }
        setSnapshot(data);
        setLoading(false);
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        console.error('[ExchangeSection] 汇率快照加载失败', error);
        if (requestId === snapshotRequestIdRef.current) setLoading(false);
      });

    return () => controller.abort();
  }, [refreshKey, autoTick]);

  // 历史走势：仅天数/刷新变化时拉取逐日全量快照，任意货币对共用同一份数据
  useEffect(() => {
    if (!snapshot || snapshot.source !== 'real') {
      historyKeyRef.current = '';
      return;
    }
    // 同一「数据日期 + 窗口」的历史不会变化：自动刷新拿到同日快照时沿用已加载历史，避免清空闪烁与重复请求
    const historyKey = `${snapshot.date}:${historyDays}`;
    if (historyKeyRef.current === historyKey) return;
    historyKeyRef.current = historyKey;
    const requestId = ++historyRequestIdRef.current;
    const controller = new AbortController();
    setHistoryStatus('loading');
    setRateDays([]);
    setMissingDates([]);

    void fetchRealRateHistoryMatrix(historyDays, controller.signal, snapshot.date)
      .then(({ days, missingDates: missing }) => {
        if (requestId !== historyRequestIdRef.current || controller.signal.aborted) return;
        if (days.length < 2) {
          historyKeyRef.current = '';
          setHistoryStatus('error');
          return;
        }
        setRateDays(days);
        setMissingDates(missing);
        setHistoryStatus('ready');
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        console.warn('[ExchangeSection] 汇率历史拉取失败', error);
        if (requestId !== historyRequestIdRef.current) return;
        historyKeyRef.current = '';
        setRateDays([]);
        setMissingDates([]);
        setHistoryStatus('error');
      });

    return () => controller.abort();
  }, [snapshot, historyDays]);
  /* eslint-enable react-hooks/set-state-in-effect */

  const selectedHistory = useMemo(
    () => historyForPair(rateDays, baseCurrency, targetCurrency),
    [rateDays, baseCurrency, targetCurrency],
  );
  const isRealSnapshot = snapshot?.source === 'real';
  const realHistoryReady =
    isRealSnapshot && historyStatus === 'ready' && selectedHistory.length >= 2;

  const customRate = useMemo<ExchangeRateResult>(() => {
    if (!snapshot) {
      // 快照未就绪时用 mock 兜底展示（骨架屏阶段的占位）
      const mock = generateMockRateHistory(baseCurrency, targetCurrency, 1, 0);
      return {
        rate: mock.at(-1)?.rate ?? 0,
        change: 0,
        changePercent: 0,
        trend: 'flat',
        updatedAt: '加载中…',
        historyReady: false,
      };
    }
    if (snapshot.source === 'real') {
      // 真实源：历史就绪才计算涨跌；未就绪时只给出当前汇率，绝不拿 mock 历史冒充真实涨跌
      return deriveRate(
        snapshot,
        realHistoryReady ? selectedHistory : [],
        baseCurrency,
        targetCurrency,
      );
    }
    // 降级 mock：用锚定当前汇率的模拟历史推导涨跌，与下方的模拟走势图口径一致
    const mockHistory = generateMockRateHistory(
      baseCurrency,
      targetCurrency,
      historyDays,
      refreshKey,
      deriveRate(snapshot, [], baseCurrency, targetCurrency).rate || undefined,
    );
    return deriveRate(snapshot, mockHistory, baseCurrency, targetCurrency);
  }, [snapshot, selectedHistory, baseCurrency, targetCurrency, historyDays, refreshKey, realHistoryReady]);

  const historyData = useMemo(() => {
    if (snapshot?.source === 'real') {
      // 真实源未就绪不发模拟曲线；就绪后直接用真实采样点（通常是交易日）
      if (!realHistoryReady) return [];
      return selectedHistory.map((p) => ({ date: p.date, value: p.rate }));
    }
    // mock 源：模拟历史，锚定当前汇率
    const raw = generateMockRateHistory(baseCurrency, targetCurrency, historyDays, refreshKey, customRate.rate || undefined);
    return raw.map((p) => ({ date: p.date, value: p.rate }));
  }, [snapshot, realHistoryReady, selectedHistory, baseCurrency, targetCurrency, historyDays, refreshKey, customRate.rate]);

  // 常用货币对数据（每个货币对各取自己的逐日历史，不共用选中货币对的历史）
  const popularRates = useMemo<IExchangeRate[]>(() => {
    return POPULAR_PAIRS.map((p, i) => {
      const pairLabel = `${CURRENCIES.find((c) => c.code === p.base)?.name ?? p.base}/${CURRENCIES.find((c) => c.code === p.target)?.name ?? p.target}`;
      if (snapshot) {
        const currentRate = deriveRate(snapshot, [], p.base, p.target).rate;
        let derived: ExchangeRateResult;
        if (snapshot.source === 'real') {
          const pairHistory = historyStatus === 'ready' ? historyForPair(rateDays, p.base, p.target) : [];
          derived = deriveRate(snapshot, pairHistory.length >= 2 ? pairHistory : [], p.base, p.target);
        } else {
          const mockHistory = generateMockRateHistory(p.base, p.target, historyDays, refreshKey, currentRate || undefined);
          derived = deriveRate(snapshot, mockHistory, p.base, p.target);
        }
        return {
          id: `pop-${i}`,
          baseCurrency: p.base,
          targetCurrency: p.target,
          pair: pairLabel,
          rate: derived.rate,
          change: derived.change,
          changePercent: derived.changePercent,
          trend: derived.trend,
          updatedAt: derived.updatedAt,
          historyReady: derived.historyReady,
        };
      }
      return {
        id: `pop-${i}`,
        baseCurrency: p.base,
        targetCurrency: p.target,
        pair: pairLabel,
        rate: 0,
        change: 0,
        changePercent: 0,
        trend: 'flat' as const,
        updatedAt: '',
        historyReady: false,
      };
    });
  }, [snapshot, rateDays, historyStatus, historyDays, refreshKey]);

  const swapCurrencies = () => {
    const temp = baseCurrency;
    setBaseCurrency(targetCurrency);
    setTargetCurrency(temp);
  };

  return {
    baseCurrency,
    targetCurrency,
    setBaseCurrency,
    setTargetCurrency,
    swapCurrencies,
    loading,
    snapshot,
    customRate,
    historyData,
    historyStatus,
    popularRates,
    missingDates,
  };
}