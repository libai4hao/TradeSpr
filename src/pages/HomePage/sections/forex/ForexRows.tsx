import type { ReactNode } from 'react';
import { motion } from 'framer-motion';
import {
  ArrowDownRight,
  ArrowUpRight,
  BarChart3,
  CheckCircle,
  Clock,
  Download,
  Share2,
  Target,
  TrendingDown as TrendingDownIcon,
  TrendingUp,
  Trophy,
  Wallet,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import AnimatedNumber from '@/components/AnimatedNumber';
import type { IClosedTrade, IPosition, ISimulationReport } from '@/data/forex-trading';
import { formatSignedPct, formatSignedUsd, pnlTone } from './format';
import { downloadShareCard } from './share-card';

export function AccountStat({
  label,
  value,
  isPnL = false,
  large = false,
}: {
  label: string;
  value: number;
  isPnL?: boolean;
  large?: boolean;
}) {
  return (
    <div>
      <div className="text-[11px] text-muted-foreground mb-0.5">{label}</div>
      <div
        className={`font-semibold tabular-nums ${large ? 'text-2xl md:text-3xl' : 'text-base'} ${
          isPnL ? pnlTone(value) : 'text-foreground'
        }`}
      >
        {value < 0 ? '-' : isPnL && value > 0 ? '+' : ''}
        <AnimatedNumber value={Math.abs(value)} decimals={2} prefix="$" />
      </div>
    </div>
  );
}

export function PositionRow({
  position,
  onClose,
}: {
  position: IPosition;
  onClose: () => void;
}) {
  const decimals = position.pair.pip >= 0.01 ? 2 : 4;

  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: -4 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, height: 0 }}
      className="rounded-lg border border-border/40 bg-background/60 p-3"
    >
      <div className="flex items-center justify-between mb-2">
        <div className="flex items-center gap-2">
          <Badge
            variant="outline"
            className={`text-[10px] ${
              position.direction === 'buy'
                ? 'bg-rose-500/10 text-rose-300 border-rose-400/30'
                : 'bg-emerald-500/10 text-emerald-300 border-emerald-400/30'
            }`}
          >
            {position.direction === 'buy' ? (
              <ArrowUpRight className="size-3 mr-0.5" />
            ) : (
              <ArrowDownRight className="size-3 mr-0.5" />
            )}
            {position.direction === 'buy' ? '买入' : '卖出'}
          </Badge>
          <span className="text-sm font-semibold">{position.pair.symbol}</span>
          <span className="text-xs text-muted-foreground">
            {position.amount.toLocaleString()} {position.pair.base}
          </span>
        </div>
        <Button size="sm" variant="outline" className="h-7 text-xs" onClick={onClose}>
          平仓
        </Button>
      </div>
      <div className="grid grid-cols-4 gap-2 text-xs">
        <div>
          <div className="text-muted-foreground">开仓价</div>
          <div className="font-medium tabular-nums">
            {position.openPrice.toFixed(decimals)}
          </div>
        </div>
        <div>
          <div className="text-muted-foreground">现价</div>
          <div className="font-medium tabular-nums">
            {position.currentPrice.toFixed(decimals)}
          </div>
        </div>
        <div>
          <div className="text-muted-foreground">
            <Clock className="size-3 inline mr-0.5" />
            开仓时间
          </div>
          <div className="font-medium tabular-nums">{position.openTime}</div>
        </div>
        <div className="text-right">
          <div className="text-muted-foreground">浮动盈亏</div>
          <div className={`font-semibold tabular-nums ${pnlTone(position.floatingPnL)}`}>
            {formatSignedUsd(position.floatingPnL)}
          </div>
        </div>
      </div>
    </motion.div>
  );
}

export function HistoryRow({ trade }: { trade: IClosedTrade }) {
  const decimals = trade.pair.pip >= 0.01 ? 2 : 4;

  return (
    <motion.div
      initial={{ opacity: 0, y: -4 }}
      animate={{ opacity: 1, y: 0 }}
      className="rounded-lg border border-border/30 bg-muted/20 p-3"
    >
      <div className="flex items-center justify-between mb-1.5">
        <div className="flex items-center gap-2">
          <Badge
            variant="outline"
            className={`text-[10px] ${
              trade.direction === 'buy'
                ? 'bg-rose-500/10 text-rose-300 border-rose-400/30'
                : 'bg-emerald-500/10 text-emerald-300 border-emerald-400/30'
            }`}
          >
            {trade.direction === 'buy' ? '买入' : '卖出'}
          </Badge>
          <span className="text-sm font-medium">{trade.pair.symbol}</span>
          <span className="text-xs text-muted-foreground">
            {trade.amount.toLocaleString()} {trade.pair.base}
          </span>
        </div>
        <div className={`text-sm font-semibold tabular-nums ${pnlTone(trade.pnl)}`}>
          {formatSignedUsd(trade.pnl)}
        </div>
      </div>
      <div className="grid grid-cols-3 gap-2 text-xs text-muted-foreground">
        <div>
          开:{' '}
          <span className="text-foreground font-medium tabular-nums">
            {trade.openPrice.toFixed(decimals)}
          </span>
        </div>
        <div>
          平:{' '}
          <span className="text-foreground font-medium tabular-nums">
            {trade.closePrice.toFixed(decimals)}
          </span>
        </div>
        <div className="text-right">
          <Clock className="size-3 inline mr-0.5" />
          {trade.closeTime}
        </div>
      </div>
    </motion.div>
  );
}

export function ReportCard({
  report,
  onView,
}: {
  report: ISimulationReport;
  onView: () => void;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: -4 }}
      animate={{ opacity: 1, y: 0 }}
      className="rounded-lg border border-border/30 bg-background/60 p-3 hover:border-primary/30 transition-colors"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <Trophy className={`size-4 shrink-0 ${pnlTone(report.totalPnL)}`} />
          <div className="min-w-0">
            <div className="truncate text-sm font-medium">{report.timeline}</div>
            <div className="truncate text-[11px] text-muted-foreground">
              {report.simStartTime} ~ {report.simEndTime}
            </div>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1 sm:gap-3">
          <div className="text-right">
            <div
              className={`text-sm font-bold tabular-nums ${pnlTone(report.totalPnL)}`}
            >
              {formatSignedPct(report.totalReturn)}
            </div>
            <div className="text-[10px] text-muted-foreground">
              {report.totalTrades} 笔交易
            </div>
          </div>
          <Button
            variant="ghost"
            size="sm"
            className="h-7 px-1.5 text-xs sm:px-2.5"
            onClick={() => downloadShareCard(report)}
          >
            <Share2 className="size-3.5" />
            分享
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="h-7 px-1.5 text-xs sm:px-2.5"
            onClick={onView}
          >
            详情
          </Button>
        </div>
      </div>
    </motion.div>
  );
}

function calcDuration(startStr: string, endStr: string): string {
  const s = new Date(startStr.replace(' ', 'T')).getTime();
  const e = new Date(endStr.replace(' ', 'T')).getTime();
  const diffMin = Math.max(1, Math.round((e - s) / 60000));
  if (diffMin < 60) return `${diffMin} 分钟`;
  const h = Math.floor(diffMin / 60);
  const m = diffMin % 60;
  return m > 0 ? `${h} 小时 ${m} 分钟` : `${h} 小时`;
}

export function ReportDetail({ report }: { report: ISimulationReport }) {
  const isProfit = report.totalPnL > 0;
  const isLoss = report.totalPnL < 0;
  return (
    <div className="space-y-4 mt-2">
      {/* 结果摘要 */}
      <div
        className={`rounded-xl p-5 text-center ${
          isProfit
            ? 'bg-gradient-to-br from-rose-500/20 to-rose-500/5'
            : isLoss
              ? 'bg-gradient-to-br from-emerald-500/20 to-emerald-500/5'
              : 'bg-gradient-to-br from-muted/40 to-muted/10'
        }`}
      >
        <div className="text-sm text-muted-foreground mb-1">
          {report.reason === 'margin_call'
            ? '爆仓结束'
            : report.reason === 'timeline_end'
              ? '时间线结束'
              : '模拟结束'}
        </div>
        <div
          className={`text-4xl font-bold tabular-nums ${pnlTone(report.totalPnL)}`}
        >
          {formatSignedPct(report.totalReturn)}
        </div>
        <div className="text-sm mt-1 text-muted-foreground">
          {isProfit ? '盈利' : isLoss ? '亏损' : '持平'} ${Math.abs(report.totalPnL).toFixed(2)}
        </div>
      </div>

      <Separator />

      {/* 详细数据 */}
      <div className="grid grid-cols-2 gap-3">
        <StatItem
          icon={<Wallet className="size-4" />}
          label="初始资金"
          value={`$${report.initialBalance.toLocaleString()}`}
        />
        <StatItem
          icon={<BarChart3 className="size-4" />}
          label="最终净值"
          value={`$${report.finalEquity.toFixed(2)}`}
        />
        <StatItem
          icon={<Target className="size-4" />}
          label="交易笔数"
          value={`${report.totalTrades} 笔`}
        />
        <StatItem
          icon={<TrendingUp className="size-4 text-emerald-300" />}
          label="胜率"
          value={`${report.winRate.toFixed(1)}%`}
        />
        <StatItem
          icon={<CheckCircle className="size-4 text-emerald-300" />}
          label="盈利 / 亏损"
          value={`${report.winningTrades} / ${report.losingTrades}`}
        />
        <StatItem
          icon={<TrendingDownIcon className="size-4 text-rose-300" />}
          label="最大回撤"
          value={`${report.maxDrawdown.toFixed(2)}%`}
        />
      </div>

      <Separator />

      {/* 真实墙钟时间（单独一行） */}
      <div className="rounded-lg bg-muted/30 p-3">
        <div className="flex items-center gap-1.5 text-muted-foreground mb-1.5">
          <Clock className="size-4" />
          <span className="text-xs">真实耗时</span>
        </div>
        <div className="text-sm font-medium tabular-nums">
          {report.startTime} → {report.endTime.split(' ')[1]}
          <span className="text-muted-foreground ml-2 font-normal text-xs">
            （共 {calcDuration(report.startTime, report.endTime)}）
          </span>
        </div>
      </div>

      <Separator />

      <div className="grid grid-cols-2 gap-3 text-xs">
        <div>
          <div className="text-muted-foreground">时间线</div>
          <div className="font-medium mt-0.5">{report.timeline}</div>
        </div>
        <div>
          <div className="text-muted-foreground">模拟时长跨度</div>
          <div className="font-medium mt-0.5 tabular-nums">
            {report.simStartTime} ~ {report.simEndTime.split(' ')[1]}
          </div>
        </div>
      </div>

      <Button
        variant="outline"
        className="w-full"
        onClick={() => downloadShareCard(report)}
      >
        <Download className="size-4" />
        保存分享卡
      </Button>
    </div>
  );
}

function StatItem({
  icon,
  label,
  value,
}: {
  icon: ReactNode;
  label: string;
  value: string;
}) {
  return (
    <div className="rounded-lg bg-muted/30 p-3">
      <div className="flex items-center gap-1.5 text-muted-foreground mb-1">
        {icon}
        <span className="text-xs">{label}</span>
      </div>
      <div className="text-base font-semibold tabular-nums">{value}</div>
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  desc,
}: {
  icon: ReactNode;
  title: string;
  desc: string;
}) {
  return (
    <div className="flex flex-col items-center justify-center py-10 text-center">
      {icon}
      <div className="text-sm font-medium text-foreground mt-3">{title}</div>
      <div className="text-xs text-muted-foreground mt-1">{desc}</div>
    </div>
  );
}