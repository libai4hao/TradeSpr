import { useState } from 'react';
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
import { CURRENCIES, useExchangeRates } from '@/hooks/useExchangeRates';
import { rateDecimals } from '@/data/exchange';

export default function ExchangeSection() {
  const [refreshKey, setRefreshKey] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const [amount, setAmount] = useState('100');
  const [historyDays, setHistoryDays] = useState(7);
  const [swapTurns, setSwapTurns] = useState(0);
  const {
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
  } = useExchangeRates(historyDays, refreshKey);
  const isRealSource = snapshot?.source === 'real';
  const historyReady = customRate.historyReady;
  const historyPointCount = historyData.length;
  const historyRange = historyPointCount >= 2
    ? `${historyData[0].date.slice(5)} ~ ${historyData[historyPointCount - 1].date.slice(5)}`
    : '';
  const historyPendingText = historyStatus === 'error' ? '历史暂缺' : '历史加载中';

  const handleRefresh = async () => {
    setRefreshing(true);
    setRefreshKey((k) => k + 1);
    await new Promise((r) => setTimeout(r, 300));
    setRefreshing(false);
  };

  const handleSwap = () => {
    swapCurrencies();
    setSwapTurns((t) => t + 180);
  };

  const parsedAmount = parseFloat(amount);
  const numAmount = Number.isFinite(parsedAmount) ? Math.max(0, parsedAmount) : 0;
  const convertedAmount = numAmount * customRate.rate;
  const reverseRate = customRate.rate > 0 ? 1 / customRate.rate : 0;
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
          <Button variant="ghost" size="icon" onClick={() => void handleRefresh()} aria-label="刷新汇率">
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
                <div className="flex items-end gap-2 sm:gap-3">
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <label htmlFor="base-currency" className="text-xs text-muted-foreground">基础货币</label>
                    <Select value={baseCurrency} onValueChange={setBaseCurrency}>
                      <SelectTrigger
                        id="base-currency"
                        className="h-11 w-full min-w-0 px-2.5 sm:px-3"
                        aria-label={`基础货币：${baseCurrency} · ${CURRENCIES.find((c) => c.code === baseCurrency)?.name ?? ''}`}
                      >
                        <SelectValue>
                          <span className="block min-w-0 truncate">
                            {baseCurrency}
                            <span className="hidden min-[360px]:inline">
                              {' · '}{CURRENCIES.find((c) => c.code === baseCurrency)?.name ?? ''}
                            </span>
                          </span>
                        </SelectValue>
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
                    className="mb-0.5 size-9 shrink-0 sm:size-10"
                    aria-label="交换货币"
                  >
                    <ArrowRightLeft
                      className="size-4 transition-transform duration-500 ease-[cubic-bezier(0.34,1.56,0.64,1)]"
                      style={{ transform: `rotate(${swapTurns}deg)` }}
                    />
                  </Button>
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <label htmlFor="target-currency" className="text-xs text-muted-foreground">目标货币</label>
                    <Select value={targetCurrency} onValueChange={setTargetCurrency}>
                      <SelectTrigger
                        id="target-currency"
                        className="h-11 w-full min-w-0 px-2.5 sm:px-3"
                        aria-label={`目标货币：${targetCurrency} · ${CURRENCIES.find((c) => c.code === targetCurrency)?.name ?? ''}`}
                      >
                        <SelectValue>
                          <span className="block min-w-0 truncate">
                            {targetCurrency}
                            <span className="hidden min-[360px]:inline">
                              {' · '}{CURRENCIES.find((c) => c.code === targetCurrency)?.name ?? ''}
                            </span>
                          </span>
                        </SelectValue>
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
                        !historyReady
                          ? 'bg-muted text-muted-foreground'
                          : isUp
                            ? 'bg-rose-500/15 text-rose-600'
                            : isDown
                              ? 'bg-emerald-500/15 text-emerald-600'
                              : 'bg-muted text-muted-foreground'
                      }`}
                    >
                      {!historyReady ? (
                        <Minus className="size-3" />
                      ) : isUp ? (
                        <TrendingUp className="size-3" />
                      ) : isDown ? (
                        <TrendingDown className="size-3" />
                      ) : (
                        <Minus className="size-3" />
                      )}
                      {historyReady
                        ? `${isUp ? '+' : ''}${customRate.changePercent.toFixed(2)}% · 近${historyDays}日`
                        : `近${historyDays}日 ${historyPendingText}`}
                    </span>
                  </div>

                  <div className="flex items-baseline gap-2">
                    <AnimatedNumber
                      value={customRate.rate}
                      decimals={rateDecimals(customRate.rate)}
                      className="text-4xl font-bold tracking-tight"
                    />
                    <span className="text-sm text-muted-foreground">
                      1 {baseCurrency} = {customRate.rate.toFixed(rateDecimals(customRate.rate))} {targetCurrency}
                    </span>
                  </div>
                  <div className="mt-1 text-xs text-muted-foreground">
                    {historyReady ? (
                      <>
                        近{historyDays}日涨跌额: {customRate.change > 0 ? '+' : ''}
                        {customRate.change.toFixed(rateDecimals(customRate.rate))}
                      </>
                    ) : (
                      <>近{historyDays}日涨跌额: {historyStatus === 'error' ? '--（真实历史暂缺）' : '--（真实历史加载中）'}</>
                    )}
                  </div>

                  {/* 走势小图 */}
                  <div className="mt-3 -mx-1">
                    <div className="mb-1 flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5">
                      <span className="min-w-0 text-xs leading-5 text-muted-foreground">
                        价格走势
                        {isRealSource && historyReady && (
                          <span className="ml-1 text-[10px] text-muted-foreground/80">
                            · {historyPointCount} 个交易日（{historyRange}）
                          </span>
                        )}
                        {!isRealSource && (
                          <span className="ml-1 text-[10px] text-muted-foreground/80">
                            · 模拟 {historyPointCount} 日
                          </span>
                        )}
                      </span>
                      <div className="ml-auto flex shrink-0 gap-1">
                        <button
                          onClick={() => setHistoryDays(7)}
                          aria-pressed={historyDays === 7}
                          className={`shrink-0 whitespace-nowrap rounded px-2 py-1 text-[10px] transition-colors ${
                            historyDays === 7
                              ? 'bg-white text-foreground shadow-sm ring-1 ring-inset ring-white/70'
                              : 'text-muted-foreground hover:bg-muted/50'
                          }`}
                        >
                          近7日
                        </button>
                        <button
                          onClick={() => setHistoryDays(30)}
                          aria-pressed={historyDays === 30}
                          className={`shrink-0 whitespace-nowrap rounded px-2 py-1 text-[10px] transition-colors ${
                            historyDays === 30
                              ? 'bg-white text-foreground shadow-sm ring-1 ring-inset ring-white/70'
                              : 'text-muted-foreground hover:bg-muted/50'
                          }`}
                        >
                          近30日
                        </button>
                      </div>
                    </div>
                    {isRealSource && !historyReady ? (
                      <div
                        role="status"
                        className={`flex h-16 items-center justify-center rounded-lg text-[11px] text-muted-foreground ${
                          historyStatus === 'error' ? 'bg-muted/30' : 'bg-muted/40 animate-pulse'
                        }`}
                      >
                        {historyStatus === 'error'
                          ? '真实历史拉取失败，暂不展示走势（不回退模拟曲线）'
                          : '真实历史走势加载中…'}
                      </div>
                    ) : (
                      <MiniTrendChart
                        data={historyData}
                        color={trendColor}
                        height={64}
                        trend={isUp ? 'up' : isDown ? 'down' : 'flat'}
                        // 真实历史：逐点直连 + 显示采样点，避免把稀疏交易日平滑成假趋势
                        smooth={!isRealSource}
                        showPoints={isRealSource}
                        ariaLabel={
                          isRealSource
                            ? `${baseCurrency}/${targetCurrency} 近${historyDays}日 ${historyPointCount} 个交易日汇率走势`
                            : `${baseCurrency}/${targetCurrency} 模拟汇率走势`
                        }
                      />
                    )}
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
                    <span className="ml-1 text-xs font-normal">
                      （{isRealSource && historyStatus !== 'ready' ? `近${historyDays}日历史${historyPendingText}` : `近${historyDays}日涨跌`}）
                    </span>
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
                              {rate.rate.toFixed(rateDecimals(rate.rate))}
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
                              {rate.historyReady === false ? (
                              <span className="text-muted-foreground">涨跌{historyPendingText}</span>
                            ) : (
                              <>
                                {up ? (
                                  <TrendingUp className="size-3" />
                                ) : flat ? (
                                  <Minus className="size-3" />
                                ) : (
                                  <TrendingDown className="size-3" />
                                )}
                                {up ? '+' : ''}
                                {rate.changePercent.toFixed(2)}%
                              </>
                            )}
                            </div>
                          </div>
                        </motion.button>
                      );
                    })}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                  <div className="space-y-0.5">
                    {snapshot?.source === 'mock' && (
                      <div className="text-amber-700">
                        当前展示模拟数据（真实数据源不可用或已配置为模拟源）
                      </div>
                    )}
                    {missingDates.length > 0 && (
                      <div>
                        历史数据缺失 {missingDates.length} 天（
                        {missingDates.slice(0, 3).join('、')}
                        {missingDates.length > 3 ? ' 等' : ''}）
                      </div>
                    )}
                  </div>
                  <div className="ml-auto text-right">
                    {isRealSource
                      ? `数据日期 ${customRate.updatedAt} · 来源 currency-api，通常滞后 1–2 天`
                      : `更新于 ${customRate.updatedAt}`}
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </CardContent>
      </Card>
    </motion.section>
  );
}
