import { useState, useMemo, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  TrendingUp,
  TrendingDown,
  Minus,
  RefreshCw,
  ArrowRightLeft,
  Calculator,
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import AnimatedNumber from '@/components/AnimatedNumber';
import MiniTrendChart from '@/components/MiniTrendChart';
import { ExchangeSkeleton } from '@/components/Skeleton';
import {
  getRatesData,
  fetchRealRateHistory,
  type MarketRatesSnapshot,
} from '@/services/market';
import {
  generateMockRateHistory,
  type IExchangeRate,
} from '@/data/exchange';

const CURRENCIES = [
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
const POPULAR_PAIRS = [
  { base: 'USD', target: 'CNY' },
  { base: 'EUR', target: 'CNY' },
  { base: 'JPY', target: 'CNY' },
  { base: 'GBP', target: 'CNY' },
  { base: 'HKD', target: 'CNY' },
  { base: 'AUD', target: 'CNY' },
];

interface ExchangeRateResult {
  rate: number;
  change: number;
  changePercent: number;
  trend: 'up' | 'down' | 'flat';
  updatedAt: string;
}

/** 由快照换算任意货币对；涨跌以历史首尾为基准 */
function deriveRate(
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
  const change = first !== undefined && last !== undefined ? +(last - first).toFixed(4) : 0;
  const changePercent =
    first !== undefined && first > 0 ? +(((last ?? first) - first) / first * 100).toFixed(2) : 0;
  const trend: 'up' | 'down' | 'flat' =
    change > 0 ? 'up' : change < 0 ? 'down' : 'flat';

  return {
    rate: +rate.toFixed(4),
    change,
    changePercent,
    trend,
    updatedAt: snapshot.source === 'real'
      ? `${snapshot.date}（真实汇率，来源 currency-api）`
      : `模拟数据 · ${snapshot.fetchedAt.toLocaleTimeString('zh-CN')}`,
  };
}

export default function ExchangeSection() {
  const [baseCurrency, setBaseCurrency] = useState('USD');
  const [targetCurrency, setTargetCurrency] = useState('CNY');
  const [refreshKey, setRefreshKey] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const [loading, setLoading] = useState(true);
  const [amount, setAmount] = useState('100');
  const [historyDays, setHistoryDays] = useState(7);
  const [swapTurns, setSwapTurns] = useState(0);
  const [snapshot, setSnapshot] = useState<MarketRatesSnapshot | null>(null);
  const [history, setHistory] = useState<Array<{ date: string; rate: number }>>([]);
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

  // 历史走势：选择货币对或天数变化时拉取真实历史（仅真实源）
  useEffect(() => {
    if (!snapshot || snapshot.source !== 'real') return;
    const requestId = ++requestIdRef.current;
    const controller = new AbortController();

    void fetchRealRateHistory(baseCurrency, targetCurrency, historyDays, controller.signal)
      .then((points) => {
        if (requestId !== requestIdRef.current || controller.signal.aborted) return;
        setHistory(points);
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        console.warn('[ExchangeSection] 汇率历史拉取失败，走势图留空', error);
        setHistory([]);
      });

    return () => controller.abort();
  }, [snapshot, baseCurrency, targetCurrency, historyDays]);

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
    return deriveRate(snapshot, history, baseCurrency, targetCurrency);
  }, [snapshot, history, baseCurrency, targetCurrency]);

  const historyData = useMemo(() => {
    if (history.length >= 2) return history.map((p) => ({ date: p.date, value: p.rate }));
    // 真实历史未就绪（或 mock 源）：回退 mock 历史，锚定当前汇率
    const raw = generateMockRateHistory(baseCurrency, targetCurrency, historyDays, refreshKey, customRate.rate || undefined);
    return raw.map((p) => ({ date: p.date, value: p.rate }));
  }, [history, baseCurrency, targetCurrency, historyDays, refreshKey, customRate.rate]);

  // 常用货币对数据
  const popularRates = useMemo<IExchangeRate[]>(() => {
    return POPULAR_PAIRS.map((p, i) => {
      if (snapshot) {
        const derived = deriveRate(snapshot, history, p.base, p.target);
        return {
          id: `pop-${i}`,
          baseCurrency: p.base,
          targetCurrency: p.target,
          pair: `${CURRENCIES.find((c) => c.code === p.base)?.name ?? p.base}/${CURRENCIES.find((c) => c.code === p.target)?.name ?? p.target}`,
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
        pair: `${CURRENCIES.find((c) => c.code === p.base)?.name ?? p.base}/${CURRENCIES.find((c) => c.code === p.target)?.name ?? p.target}`,
        rate: 0,
        change: 0,
        changePercent: 0,
        trend: 'flat' as const,
        updatedAt: '',
      };
    });
  }, [snapshot, history]);

  const handleRefresh = async () => {
    setRefreshing(true);
    setRefreshKey((k) => k + 1);
    await new Promise((r) => setTimeout(r, 300));
    setRefreshing(false);
  };

  const handleSwap = () => {
    const temp = baseCurrency;
    setBaseCurrency(targetCurrency);
    setTargetCurrency(temp);
    setSwapTurns((t) => t + 180);
  };

  const parsedAmount = parseFloat(amount);
  const numAmount = Number.isFinite(parsedAmount) ? Math.max(0, parsedAmount) : 0;
  const convertedAmount = numAmount * customRate.rate;
  const reverseRate = 1 / customRate.rate;
  const reverseAmount = numAmount * reverseRate;

  const isUp = customRate.trend === 'up';
  const isDown = customRate.trend === 'down';
  const trendColor = isUp ? '#e11d48' : isDown ? '#059669' : '#94a3b8'; // 涨红跌绿，持平中性

  return (
    <motion.section
      initial={{ opacity: 0, y: 20 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true }}
      transition={{ duration: 0.5, delay: 0.1, ease: [0.16, 1, 0.3, 1] }}
    >
      <Card className="relative overflow-hidden border-border/60 bg-card/80 shadow-[0_18px_40px_-30px_rgba(24,39,75,0.35)] ring-1 ring-inset ring-white/60 backdrop-blur-sm">
        <CardHeader className="flex flex-row items-center justify-between pb-2">
          <div className="flex items-center gap-2">
            <div className="size-9 rounded-lg bg-info/10 text-info flex items-center justify-center">
              <ArrowRightLeft className="size-5" />
            </div>
            <div>
              <CardTitle className="text-lg font-semibold">汇率查询</CardTitle>
              <p className="text-xs text-muted-foreground">
                {snapshot?.source === 'real' ? '真实汇率 · 常用货币对一键换算' : '模拟汇率 · 常用货币对一键换算'}
              </p>
            </div>
          </div>
          <Button variant="ghost" size="icon" onClick={handleRefresh} aria-label="刷新汇率">
            <RefreshCw className={`size-4 ${refreshing ? 'animate-spin' : ''}`} />
          </Button>
        </CardHeader>

        <CardContent className="space-y-5">
          <AnimatePresence mode="wait">
            {loading ? (
              <motion.div
                key="skeleton"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.2 }}
              >
                <ExchangeSkeleton />
              </motion.div>
            ) : (
              <motion.div
                key="content"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.4, ease: 'easeOut' }}
                className="space-y-5"
              >
                {/* 自定义货币对选择器 */}
                <div className="flex items-end gap-3">
                  <div className="flex-1 space-y-1.5">
                    <label htmlFor="base-currency" className="text-xs text-muted-foreground">基础货币</label>
                    <Select value={baseCurrency} onValueChange={setBaseCurrency}>
                      <SelectTrigger id="base-currency" className="h-11">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {CURRENCIES.map((c) => (
                          <SelectItem key={c.code} value={c.code} disabled={c.code === targetCurrency}>
                            {c.code} · {c.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <Button
                    variant="outline"
                    size="icon"
                    onClick={handleSwap}
                    className="mb-0.5 shrink-0"
                    aria-label="交换货币"
                  >
                    <ArrowRightLeft
                      className="size-4 transition-transform duration-500 ease-[cubic-bezier(0.34,1.56,0.64,1)]"
                      style={{ transform: `rotate(${swapTurns}deg)` }}
                    />
                  </Button>
                  <div className="flex-1 space-y-1.5">
                    <label htmlFor="target-currency" className="text-xs text-muted-foreground">目标货币</label>
                    <Select value={targetCurrency} onValueChange={setTargetCurrency}>
                      <SelectTrigger id="target-currency" className="h-11">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {CURRENCIES.map((c) => (
                          <SelectItem key={c.code} value={c.code} disabled={c.code === baseCurrency}>
                            {c.code} · {c.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                {/* 当前汇率大卡 + 走势小图 */}
                <div className="relative overflow-hidden rounded-xl border border-info/15 bg-gradient-to-br from-info/10 via-info/5 to-transparent p-5 shadow-[inset_0_1px_0_rgba(255,255,255,0.7)]">
                  <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-info/40 to-transparent" />
                  <div className="flex items-center justify-between mb-3">
                    <span className="text-sm font-medium text-muted-foreground">
                      {CURRENCIES.find((c) => c.code === baseCurrency)?.name ?? baseCurrency}
                      /
                      {CURRENCIES.find((c) => c.code === targetCurrency)?.name ?? targetCurrency}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 text-xs font-semibold px-2 py-0.5 rounded-full ${
                        isUp
                          ? 'bg-rose-500/15 text-rose-600'
                          : isDown
                            ? 'bg-emerald-500/15 text-emerald-600'
                            : 'bg-muted text-muted-foreground'
                      }`}
                    >
                      {isUp ? (
                        <TrendingUp className="size-3" />
                      ) : isDown ? (
                        <TrendingDown className="size-3" />
                      ) : (
                        <Minus className="size-3" />
                      )}
                      {isUp ? '+' : ''}
                      {customRate.changePercent.toFixed(2)}%
                    </span>
                  </div>

                  <div className="flex items-baseline gap-2">
                    <AnimatedNumber
                      value={customRate.rate}
                      decimals={4}
                      className="text-4xl font-bold tracking-tight"
                    />
                    <span className="text-sm text-muted-foreground">
                      1 {baseCurrency} = {customRate.rate.toFixed(4)} {targetCurrency}
                    </span>
                  </div>
                  <div className="mt-1 text-xs text-muted-foreground">
                    涨跌额: {customRate.change > 0 ? '+' : ''}
                    {customRate.change.toFixed(4)}
                  </div>

                  {/* 走势小图 */}
                  <div className="mt-3 -mx-1">
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-xs text-muted-foreground">价格走势</span>
                      <div className="flex gap-1">
                        <button
                          onClick={() => setHistoryDays(7)}
                          className={`text-[10px] px-2 py-0.5 rounded transition-colors ${
                            historyDays === 7
                              ? 'bg-white text-foreground shadow-sm ring-1 ring-inset ring-white/70'
                              : 'text-muted-foreground hover:bg-muted/50'
                          }`}
                        >
                          7天
                        </button>
                        <button
                          onClick={() => setHistoryDays(30)}
                          className={`text-[10px] px-2 py-0.5 rounded transition-colors ${
                            historyDays === 30
                              ? 'bg-white text-foreground shadow-sm ring-1 ring-inset ring-white/70'
                              : 'text-muted-foreground hover:bg-muted/50'
                          }`}
                        >
                          30天
                        </button>
                      </div>
                    </div>
                    <MiniTrendChart data={historyData} color={trendColor} height={64} trend={isUp ? 'up' : isDown ? 'down' : 'flat'} />
                  </div>
                </div>

                {/* 汇率换算器 */}
                <div className="rounded-lg border border-border/40 bg-background/60 p-4">
                  <div className="flex items-center gap-1.5 mb-3">
                    <Calculator className="size-4 text-info" />
                    <span className="text-sm font-medium">汇率换算</span>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <label htmlFor="exchange-amount" className="text-xs text-muted-foreground">{baseCurrency}</label>
                      <div className="relative">
                        <Input
                          id="exchange-amount"
                          type="number"
                          min={0}
                          value={amount}
                          onChange={(e) => setAmount(e.target.value)}
                          className="h-11 pr-12 font-medium tabular-nums"
                        />
                        <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">
                          {baseCurrency}
                        </span>
                      </div>
                    </div>
                    <div className="space-y-1.5">
                      <label htmlFor="exchange-result" className="text-xs text-muted-foreground">{targetCurrency}</label>
                      <div className="relative">
                        <Input
                          id="exchange-result"
                          type="text"
                          readOnly
                          value={convertedAmount.toLocaleString('zh-CN', {
                            minimumFractionDigits: 2,
                            maximumFractionDigits: 4,
                          })}
                          className="h-11 pr-12 font-medium tabular-nums bg-muted/30"
                        />
                        <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">
                          {targetCurrency}
                        </span>
                      </div>
                    </div>
                  </div>
                  <div className="mt-2 text-xs text-muted-foreground">
                    反向: {numAmount.toLocaleString()} {targetCurrency} ={' '}
                    {reverseAmount.toLocaleString('zh-CN', {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 4,
                    })}{' '}
                    {baseCurrency}
                  </div>
                </div>

                {/* 常用货币对列表 */}
                <div>
                  <div className="text-sm font-medium text-muted-foreground mb-2">
                    常用货币对
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                    {popularRates.map((rate, i) => {
                      const up = rate.trend === 'up';
                      const flat = rate.trend === 'flat';
                      return (
                        <motion.button
                          key={rate.id}
                          type="button"
                          initial={{ opacity: 0, y: 8 }}
                          whileInView={{ opacity: 1, y: 0 }}
                          viewport={{ once: true }}
                          transition={{ duration: 0.3, delay: i * 0.05 }}
                          className="flex w-full items-center justify-between rounded-lg border border-border/40 bg-background/60 p-3 text-left hover:bg-muted/40 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-info/30"
                          onClick={() => {
                            setBaseCurrency(rate.baseCurrency);
                            setTargetCurrency(rate.targetCurrency);
                          }}
                        >
                          <div>
                            <div className="text-sm font-medium">{rate.pair}</div>
                            <div className="text-xs text-muted-foreground">
                              {rate.baseCurrency}/{rate.targetCurrency}
                            </div>
                          </div>
                          <div className="text-right">
                            <div className="text-sm font-semibold tabular-nums">
                              {rate.rate.toFixed(4)}
                            </div>
                            <div
                              className={`text-xs tabular-nums flex items-center justify-end gap-0.5 ${
                                up
                                  ? 'text-rose-500'
                                  : flat
                                    ? 'text-muted-foreground'
                                    : 'text-emerald-600'
                              }`}
                            >
                              {up ? (
                                <TrendingUp className="size-3" />
                              ) : flat ? (
                                <Minus className="size-3" />
                              ) : (
                                <TrendingDown className="size-3" />
                              )}
                              {up ? '+' : ''}
                              {rate.changePercent.toFixed(2)}%
                            </div>
                          </div>
                        </motion.button>
                      );
                    })}
                  </div>
                </div>

                <div className="text-xs text-muted-foreground text-right">
                  更新于 {customRate.updatedAt}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </CardContent>
      </Card>
    </motion.section>
  );
}
