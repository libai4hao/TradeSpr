import { useState, useMemo, useEffect, useRef } from 'react';
import {
  getRatesData,
  fetchRealRateHistoryMatrix,
  type MarketRatesSnapshot,
  type MarketRateDay,
} from '@/services/market';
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

export interface ExchangeRateResult {
  rate: number;
  change: number;
  changePercent: number;
  trend: 'up' | 'down' | 'flat';
  updatedAt: string;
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

  const first = history[0]?.rate;
  const last = history.at(-1)?.rate;
  const change = first !== undefined && last !== undefined ? roundRate(last - first) : 0;
  const changePercent =
    first !== undefined && first > 0 ? +(((last ?? first) - first) / first * 100).toFixed(2) : 0;
  const trend: 'up' | 'down' | 'flat' =
    change > 0 ? 'up' : change < 0 ? 'down' : 'flat';

  return {
    rate: roundRate(rate),
    change,
    changePercent,
    trend,
    updatedAt: snapshot.source === 'real'
      ? `${snapshot.date}（真实汇率，来源 currency-api）`
      : `模拟数据 · ${snapshot.fetchedAt.toLocaleTimeString('zh-CN')}`,
  };
}

/**
 * 汇率模块数据 Hook：真实优先 + 失败降级 mock；逐日全量历史供选中对与常用对各自换算。
 */
export function useExchangeRates(historyDays: number, refreshKey: number) {
  const [baseCurrency, setBaseCurrency] = useState('USD');
  const [targetCurrency, setTargetCurrency] = useState('CNY');
  const [loading, setLoading] = useState(true);
  const [snapshot, setSnapshot] = useState<MarketRatesSnapshot | null>(null);
  const [rateDays, setRateDays] = useState<MarketRateDay[]>([]);
  const [missingDates, setMissingDates] = useState<string[]>([]);
  const requestIdRef = useRef(0);

  // 快照加载：真实优先，失败降级 mock；refreshKey / 定时刷新都会重新拉取。
  /* eslint-disable react-hooks/set-state-in-effect -- 进入加载态需在 effect 内同步置位（同 WeatherSection 模式）。 */
  useEffect(() => {
    const requestId = ++requestIdRef.current;
    const controller = new AbortController();
    setLoading(true);

    void getRatesData(controller.signal)
      .then((data) => {
        if (requestId !== requestIdRef.current || controller.signal.aborted) return;
        if (data.source !== 'real') {
          setRateDays([]);
          setMissingDates([]);
        }
        setSnapshot(data);
        setLoading(false);
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        console.error('[ExchangeSection] 汇率快照加载失败', error);
        if (requestId === requestIdRef.current) setLoading(false);
      });

    return () => controller.abort();
  }, [refreshKey]);
  /* eslint-enable react-hooks/set-state-in-effect */

  // 历史走势：仅天数/刷新变化时拉取逐日全量快照，任意货币对共用同一份数据
  useEffect(() => {
    if (!snapshot || snapshot.source !== 'real') return;
    const requestId = ++requestIdRef.current;
    const controller = new AbortController();

    void fetchRealRateHistoryMatrix(historyDays, controller.signal, snapshot.date)
      .then(({ days, missingDates: missing }) => {
        if (requestId !== requestIdRef.current || controller.signal.aborted) return;
        setRateDays(days);
        setMissingDates(missing);
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        console.warn('[ExchangeSection] 汇率历史拉取失败，走势图回退模拟走势', error);
        setRateDays([]);
        setMissingDates([]);
      });

    return () => controller.abort();
  }, [snapshot, historyDays]);

  const selectedHistory = useMemo(
    () => historyForPair(rateDays, baseCurrency, targetCurrency),
    [rateDays, baseCurrency, targetCurrency],
  );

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
      };
    }
    // 真实历史未就绪/拉取失败、或快照本身降级 mock 时，用锚定当前汇率的模拟历史推导涨跌，
    // 与下方的模拟走势图口径一致，避免涨跌静默归零。
    const effectiveHistory = selectedHistory.length >= 2
      ? selectedHistory
      : generateMockRateHistory(
          baseCurrency,
          targetCurrency,
          historyDays,
          refreshKey,
          deriveRate(snapshot, [], baseCurrency, targetCurrency).rate || undefined,
        );
    return deriveRate(snapshot, effectiveHistory, baseCurrency, targetCurrency);
  }, [snapshot, selectedHistory, baseCurrency, targetCurrency, historyDays, refreshKey]);

  const historyData = useMemo(() => {
    if (selectedHistory.length >= 2) {
      return selectedHistory.map((p) => ({ date: p.date, value: p.rate }));
    }
    // 真实历史未就绪（或 mock 源）：回退 mock 历史，锚定当前汇率
    const raw = generateMockRateHistory(baseCurrency, targetCurrency, historyDays, refreshKey, customRate.rate || undefined);
    return raw.map((p) => ({ date: p.date, value: p.rate }));
  }, [selectedHistory, baseCurrency, targetCurrency, historyDays, refreshKey, customRate.rate]);

  // 常用货币对数据（每个货币对各取自己的逐日历史，不共用选中货币对的历史）
  const popularRates = useMemo<IExchangeRate[]>(() => {
    return POPULAR_PAIRS.map((p, i) => {
      const pairLabel = `${CURRENCIES.find((c) => c.code === p.base)?.name ?? p.base}/${CURRENCIES.find((c) => c.code === p.target)?.name ?? p.target}`;
      if (snapshot) {
        const pairHistory = historyForPair(rateDays, p.base, p.target);
        const currentRate = deriveRate(snapshot, [], p.base, p.target).rate;
        const effectiveHistory = pairHistory.length >= 2
          ? pairHistory
          : generateMockRateHistory(p.base, p.target, historyDays, refreshKey, currentRate || undefined);
        const derived = deriveRate(snapshot, effectiveHistory, p.base, p.target);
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
      };
    });
  }, [snapshot, rateDays, historyDays, refreshKey]);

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
    popularRates,
    missingDates,
  };
}