import { useState, useMemo, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  TrendingUp,
  TrendingDown,
  RefreshCw,
  Gem,
  ArrowUp,
  ArrowDown,
  Minus,
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import AnimatedNumber from '@/components/AnimatedNumber';
import MiniTrendChart from '@/components/MiniTrendChart';
import { GoldSkeleton } from '@/components/Skeleton';
import {
  getGoldData,
  fetchRealGoldHistory,
  type MarketGoldSnapshot,
} from '@/services/market';
import {
  generateMockGoldPrices,
  generateMockGoldHistory,
  type IGoldPrice,
} from '@/data/gold';

function GoldCard({ price, index, historyData }: { price: IGoldPrice; index: number; historyData: Array<{ date: string; value: number }> }) {
  const isUp = price.change > 0;
  const isDown = price.change < 0;
  const TrendIcon = isUp ? TrendingUp : isDown ? TrendingDown : Minus;
  const trendColor = isUp ? '#e11d48' : isDown ? '#059669' : '#94a3b8'; // 涨红跌绿，持平中性

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true }}
      transition={{ duration: 0.4, delay: index * 0.08, ease: [0.16, 1, 0.3, 1] }}
      whileHover={{ y: -3, transition: { duration: 0.2 } }}
      className="group relative flex flex-col overflow-hidden rounded-xl border border-amber-900/10 bg-card/85 p-5 ring-1 ring-inset ring-amber-200/30 shadow-[0_14px_34px_-26px_rgba(120,80,10,0.35)] transition-shadow duration-300 hover:shadow-[0_20px_40px_-24px_rgba(146,98,18,0.45)]"
    >
      {/* 香槟金扫光：hover 时掠过卡片表面 */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -translate-x-full bg-gradient-to-r from-transparent via-amber-200/25 to-transparent transition-transform duration-700 ease-out group-hover:translate-x-full"
      />
      <div className="flex items-start justify-between mb-3">
        <div>
          <h3 className="text-sm font-semibold text-foreground">{price.name}</h3>
          <p className="text-xs text-muted-foreground mt-0.5">{price.unit}</p>
        </div>
        <div
          className={`flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${
            isUp
              ? 'bg-rose-500/10 text-rose-600'
              : isDown
                ? 'bg-emerald-500/10 text-emerald-600'
                : 'bg-muted text-muted-foreground'
          }`}
        >
          <TrendIcon className="size-3" />
          {isUp ? '+' : ''}
          {price.changePercent.toFixed(2)}%
        </div>
      </div>

      <div className="mb-3">
        <div className="flex items-baseline gap-1.5">
          <AnimatedNumber
            value={price.price}
            decimals={2}
            className="text-3xl font-bold tracking-tight"
          />
        </div>
        <div
          className={`text-sm mt-1 tabular-nums ${
            isUp
              ? 'text-rose-600'
              : isDown
                ? 'text-emerald-600'
                : 'text-muted-foreground'
          }`}
        >
          {isUp ? (
            <ArrowUp className="size-3 inline mr-0.5" />
          ) : isDown ? (
            <ArrowDown className="size-3 inline mr-0.5" />
          ) : (
            <Minus className="size-3 inline mr-0.5" />
          )}
          {price.change > 0 ? '+' : ''}
          {price.change.toFixed(2)}
        </div>
      </div>

      {/* 迷你走势图 */}
      <div className="-mx-2 mb-3">
        <MiniTrendChart data={historyData} color={trendColor} height={50} trend={isUp ? 'up' : isDown ? 'down' : 'flat'} />
      </div>

      <div className="grid grid-cols-3 gap-2 pt-3 border-t border-border/30">
        <div>
          <div className="text-[11px] text-muted-foreground">开盘</div>
          <div className="text-sm font-medium tabular-nums mt-0.5">
            {Number.isFinite(price.open) ? price.open.toFixed(2) : '--'}
          </div>
        </div>
        <div>
          <div className="text-[11px] text-muted-foreground">最高</div>
          <div className="text-sm font-medium tabular-nums mt-0.5 text-rose-600">
            {Number.isFinite(price.high) ? price.high.toFixed(2) : '--'}
          </div>
        </div>
        <div>
          <div className="text-[11px] text-muted-foreground">最低</div>
          <div className="text-sm font-medium tabular-nums mt-0.5 text-emerald-600">
            {Number.isFinite(price.low) ? price.low.toFixed(2) : '--'}
          </div>
        </div>
      </div>
    </motion.div>
  );
}

export default function GoldSection() {
  const [refreshKey, setRefreshKey] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const [loading, setLoading] = useState(true);
  const [snapshot, setSnapshot] = useState<MarketGoldSnapshot | null>(null);
  const [spotHistory, setSpotHistory] = useState<Array<{ date: string; price: number }>>([]);
  const requestIdRef = useRef(0);

  // 快照加载：真实优先（XAU 现价 + 国内派生），失败降级 mock。
  /* eslint-disable react-hooks/set-state-in-effect -- 进入加载态需在 effect 内同步置位（同 WeatherSection 模式）。 */
  useEffect(() => {
    const requestId = ++requestIdRef.current;
    const controller = new AbortController();
    setLoading(true);

    void getGoldData(controller.signal)
      .then((data) => {
        if (requestId !== requestIdRef.current || controller.signal.aborted) return;
        if (data.source !== 'real') setSpotHistory([]);
        setSnapshot(data);
        setLoading(false);
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        console.error('[GoldSection] 金价快照加载失败', error);
        if (requestId === requestIdRef.current) setLoading(false);
      });

    return () => controller.abort();
  }, [refreshKey]);
  /* eslint-enable react-hooks/set-state-in-effect */

  // 真实现货历史走势（30 天，CDN 逐日并行拉取）
  useEffect(() => {
    if (!snapshot || snapshot.source !== 'real') return;
    const requestId = ++requestIdRef.current;
    const controller = new AbortController();

    void fetchRealGoldHistory(30, controller.signal)
      .then((points) => {
        if (requestId !== requestIdRef.current || controller.signal.aborted) return;
        setSpotHistory(points);
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        console.warn('[GoldSection] 金价历史拉取失败', error);
        setSpotHistory([]);
      });

    return () => controller.abort();
  }, [snapshot]);

  const goldPrices = useMemo(() => {
    if (snapshot && snapshot.source === 'real') {
      // 真实快照：涨跌以 30 天现货历史首尾为基准（国内品类同比例换算涨跌百分比）
      const first = spotHistory[0]?.price;
      const last = spotHistory.at(-1)?.price ?? snapshot.prices[0].price;
      const changePercent =
        first !== undefined && first > 0 ? +(((last - first) / first) * 100).toFixed(2) : 0;
      return snapshot.prices.map((p) => ({
        ...p,
        change: +((p.price * changePercent) / 100).toFixed(2),
        changePercent,
      }));
    }
    // 无快照或降级 mock：保留 mock 生成器自带的涨跌数据
    return snapshot ? snapshot.prices : generateMockGoldPrices(refreshKey);
  }, [snapshot, spotHistory, refreshKey]);

  const handleRefresh = async () => {
    setRefreshing(true);
    setRefreshKey((k) => k + 1);
    await new Promise((r) => setTimeout(r, 300));
    setRefreshing(false);
  };

  const domesticGold = goldPrices.find(
    (p) => p.name === '人民币计价金价',
  ) ?? goldPrices[1];
  const internationalGold = goldPrices[0];

  return (
    <motion.section
      initial={{ opacity: 0, y: 20 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true }}
      transition={{ duration: 0.5, delay: 0.2, ease: [0.16, 1, 0.3, 1] }}
    >
      <Card className="relative overflow-hidden border-border/60 bg-card/80 shadow-[0_18px_40px_-30px_rgba(24,39,75,0.35)] ring-1 ring-inset ring-white/60 backdrop-blur-sm">
        <CardHeader className="flex flex-row items-center justify-between pb-2">
          <div className="flex items-center gap-2">
            <div className="size-9 rounded-lg bg-warning/15 text-warning flex items-center justify-center">
              <Gem className="size-5" />
            </div>
            <div>
              <CardTitle className="text-lg font-semibold">黄金价格</CardTitle>
              <p className="text-xs text-muted-foreground">
                {snapshot?.source === 'real' ? '真实金价 · 多品类走势追踪' : '模拟金价 · 多品类走势追踪'}
              </p>
            </div>
          </div>
          <Button variant="ghost" size="icon" onClick={handleRefresh} aria-label="刷新金价">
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
                <GoldSkeleton />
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
                {/* 金价走势概览条 */}
                <div className="relative overflow-hidden rounded-xl border border-amber-500/25 bg-gradient-to-r from-[#241a0b] via-[#2c2110] to-[#171208] p-4 text-amber-50 shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]">
                  <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-amber-300/50 to-transparent" />
                  <div className="relative flex flex-wrap items-center gap-4">
                  <div className="flex items-center gap-2">
                    <Gem className="size-5 text-amber-300" />
                    <span className="text-sm font-medium">黄金市场概览</span>
                  </div>
                  <div className="flex items-center gap-4 flex-wrap ml-auto">
                    <div className="flex items-center gap-1.5">
                      <Minus className="size-3 text-amber-200/40" />
                      <span className="text-xs text-amber-200/80">国内金价</span>
                      <span className="text-sm font-semibold tabular-nums">
                        ¥{domesticGold?.price.toFixed(2) ?? '--'}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Minus className="size-3 text-amber-200/40" />
                      <span className="text-xs text-amber-200/80">国际金价</span>
                      <span className="text-sm font-semibold tabular-nums">
                        ${internationalGold?.price.toFixed(2) ?? '--'}
                      </span>
                    </div>
                  </div>
                  </div>
                </div>

                {/* 金价卡片网格 */}
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                  {goldPrices.map((price, i) => {
                    // 真实源：现货卡用真实历史，国内品类按现货走势等比缩放；mock 源沿用 mock 历史
                    const realSpot = snapshot?.source === 'real' && spotHistory.length >= 2;
                    const scale = realSpot && spotHistory[0].price > 0
                      ? price.price / spotHistory.at(-1)!.price
                      : 1;
                    const historyData = realSpot
                      ? spotHistory.map((p) => ({ date: p.date.slice(5), value: +(p.price * scale).toFixed(2) }))
                      : generateMockGoldHistory(i, 30, refreshKey, price.price).map((p) => ({
                          date: p.date,
                          value: p.price,
                        }));
                    return (
                      <GoldCard
                        key={price.id}
                        price={price}
                        index={i}
                        historyData={historyData}
                      />
                    );
                  })}
                </div>

                <div className="text-xs text-muted-foreground text-right">
                  更新于 {goldPrices[0]?.updateTime ?? '--'}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </CardContent>
      </Card>
    </motion.section>
  );
}

