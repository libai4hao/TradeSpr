import { useState } from 'react';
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
import { useGoldMarket } from '@/hooks/useGoldMarket';
import {
  generateMockGoldHistory,
  type IGoldPrice,
} from '@/data/gold';

type GoldHistoryState = 'ready' | 'loading' | 'error';

const HISTORY_PENDING_TEXT: Record<Exclude<GoldHistoryState, 'ready'>, string> = {
  loading: '30日 历史加载中',
  error: '30日 历史暂缺',
};

function GoldCard({
  price,
  index,
  historyData,
  historyState,
}: {
  price: IGoldPrice;
  index: number;
  historyData: Array<{ date: string; value: number }>;
  historyState: GoldHistoryState;
}) {
  // 真实源历史未就绪（加载中/失败）时，价格可以展示，但涨跌与走势必须明确置为「待定」而非 0.00%
  const historyReady = historyState === 'ready';
  const isUp = historyReady && price.change > 0;
  const isDown = historyReady && price.change < 0;
  const TrendIcon = isUp ? TrendingUp : isDown ? TrendingDown : Minus;
  const trendColor = isUp ? '#e11d48' : isDown ? '#059669' : '#94a3b8'; // 涨红跌绿，持平中性
  // 真实源不提供 OHLC（NaN）：整行隐藏，不留一排 "--"
  const hasOhlc = Number.isFinite(price.open) || Number.isFinite(price.high) || Number.isFinite(price.low);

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
          <div className="flex items-center gap-1.5">
            <h3 className="text-sm font-semibold text-foreground">{price.name}</h3>
            {price.estimated && (
              <span
                className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-amber-500/10 text-amber-700 ring-1 ring-inset ring-amber-500/25"
                title="由人民币金价乘以固定系数估算，并非实时报价"
              >
                估算
              </span>
            )}
          </div>
          <p className="text-xs text-muted-foreground mt-0.5">{price.unit}</p>
        </div>
        <div
          className={`flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium whitespace-nowrap ${
            !historyReady
              ? 'bg-muted text-muted-foreground'
              : isUp
                ? 'bg-rose-500/10 text-rose-600'
                : isDown
                  ? 'bg-emerald-500/10 text-emerald-600'
                  : 'bg-muted text-muted-foreground'
          }`}
        >
          <TrendIcon className="size-3" />
          {historyReady ? (
            <>
              30日 {isUp ? '+' : ''}
              {price.changePercent.toFixed(2)}%
            </>
          ) : (
            HISTORY_PENDING_TEXT[historyState]
          )}
        </div>
      </div>

      <div className="mb-3">
        <div className="flex items-baseline gap-1.5">
          <AnimatedNumber
            value={price.price}
            decimals={2}
            className="text-4xl font-bold leading-none tracking-tight"
          />
        </div>
        {historyReady ? (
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
            <span className="text-xs text-muted-foreground mr-1">30日区间</span>
            {price.change > 0 ? '+' : ''}
            {price.change.toFixed(2)}
          </div>
        ) : (
          <div className="text-xs mt-1 text-muted-foreground">
            30日区间{' '}
            {historyState === 'loading' ? '待真实历史加载完成后计算' : '暂缺真实历史，未展示涨跌'}
          </div>
        )}
      </div>

      {/* 迷你走势图：真实源历史未就绪时不画任何替代曲线 */}
      <div className="-mx-2 mb-3">
        {historyState === 'ready' ? (
          <MiniTrendChart data={historyData} color={trendColor} height={50} trend={isUp ? 'up' : isDown ? 'down' : 'flat'} />
        ) : historyState === 'loading' ? (
          <div
            role="status"
            className="flex h-[50px] items-center justify-center rounded-lg bg-muted/40 text-[11px] text-muted-foreground animate-pulse"
          >
            真实历史走势加载中…
          </div>
        ) : (
          <div
            role="status"
            className="flex h-[50px] items-center justify-center rounded-lg bg-muted/30 text-[11px] text-muted-foreground"
          >
            真实历史走势暂不可用
          </div>
        )}
      </div>

      {hasOhlc && (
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
      )}
    </motion.div>
  );
}

export default function GoldSection() {
  const [refreshKey, setRefreshKey] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const { loading, snapshot, spotHistory, missingDates, historyStatus, goldPrices } = useGoldMarket(refreshKey);
  const historyState: GoldHistoryState =
    snapshot?.source === 'mock' || historyStatus === 'ready'
      ? 'ready'
      : historyStatus === 'error'
        ? 'error'
        : 'loading';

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
                {snapshot?.source === 'real' ? '真实现货 · 国内品类为估算' : '模拟金价 · 多品类走势追踪'}
              </p>
            </div>
          </div>
          <Button variant="ghost" size="icon" onClick={() => void handleRefresh()} aria-label="刷新金价">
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
                    const realSpot = snapshot?.source === 'real' && historyState === 'ready' && spotHistory.length >= 2;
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
                        historyState={historyState}
                      />
                    );
                  })}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                  <div className="space-y-0.5">
                    {snapshot?.source === 'mock' && (
                      <div className="text-amber-700">
                        当前展示模拟数据（真实数据源不可用或已配置为模拟源）
                      </div>
                    )}
                    {snapshot?.source === 'real' && historyState === 'loading' && (
                      <div>30 日真实历史加载中，涨跌与走势暂不展示</div>
                    )}
                    {snapshot?.source === 'real' && historyState === 'error' && (
                      <div className="text-amber-700">30 日真实历史拉取失败，涨跌与走势暂缺</div>
                    )}
                    {historyState === 'ready' && missingDates.length > 0 && (
                      <div>
                        历史数据缺失 {missingDates.length} 天（
                        {missingDates.slice(0, 3).join('、')}
                        {missingDates.length > 3 ? ' 等' : ''}）
                      </div>
                    )}
                  </div>
                  <div className="ml-auto text-right">
                    更新于 {goldPrices[0]?.updateTime ?? '--'}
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
