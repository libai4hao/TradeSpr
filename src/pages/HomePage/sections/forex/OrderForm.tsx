import { ArrowDownRight, ArrowUpRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import MiniTrendChart from '@/components/MiniTrendChart';
import { FOREX_PAIRS } from '@/data/forex-trading';
import type { ForexSimulationController } from './useForexSimulation';

interface OrderFormProps {
  ctrl: ForexSimulationController;
  simStarted: boolean;
}

/** 快速下单面板：货币对 + 迷你走势 + 买卖方向 + 金额 + 梭哈 + 提交。 */
export default function OrderForm({ ctrl, simStarted }: OrderFormProps) {
  const {
    selectedPair,
    selectedPairSymbol,
    setSelectedPairSymbol,
    currentPrice,
    timeline,
    anchorEnabled,
    realAnchor,
    miniChartData,
    miniTrend,
    direction,
    setDirection,
    amount,
    setAmount,
    orderNotionalUsd,
    availableBalance,
    positions,
    handleSubmitOrder,
    handleStartSimulation,
    setShowAllInConfirm,
  } = ctrl;

  return (
    <div className="lg:col-span-2 space-y-3">
      <div className="text-sm font-medium">快速下单</div>
      {!simStarted && (
        <div className="rounded-lg border border-cyan-400/20 bg-cyan-500/5 px-3 py-2 text-[11px] leading-relaxed text-cyan-200/80">
          选好时间线与资金 → 点下方「开始模拟」→ 下单。默认 3600x：7 天窗口约 2.8 分钟走完。
        </div>
      )}

      {/* 货币对选择 + 迷你图 */}
      <div className="rounded-lg border border-border/40 bg-background/60 p-3 space-y-2">
        <Select value={selectedPairSymbol} onValueChange={setSelectedPairSymbol}>
          <SelectTrigger className="h-10">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {FOREX_PAIRS.map((p) => (
              <SelectItem key={p.symbol} value={p.symbol}>
                {p.symbol} · {p.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <div className="flex items-baseline justify-between">
          <div className="text-2xl font-bold tabular-nums">
            {currentPrice.toFixed(selectedPair.pip >= 0.01 ? 2 : 4)}
          </div>
          <div className="text-xs text-muted-foreground">
            1 {selectedPair.base} ={' '}
            {currentPrice.toFixed(selectedPair.pip >= 0.01 ? 2 : 4)}{' '}
            {selectedPair.quote}
          </div>
        </div>
        <div className="text-[10px] leading-relaxed text-muted-foreground">
          {timeline.id !== 'current'
            ? `历史模拟基准 · ${timeline.name}（与真实行情无关）`
            : anchorEnabled
              ? realAnchor
                ? `当前时间线 · 锚定真实汇率快照 ${realAnchor.date}（来源 currency-api，交叉汇率实时换算）`
                : '当前时间线 · 真实汇率锚点加载中/不可用，暂用模拟基准'
              : '历史模拟基准 · 与真实行情无关'}
        </div>
        <MiniTrendChart
          data={miniChartData}
          color={miniTrend === 'up' ? '#e11d48' : miniTrend === 'down' ? '#059669' : '#94a3b8'}
          height={48}
          trend={miniTrend}
        />
      </div>

      <form onSubmit={handleSubmitOrder} className="space-y-3">
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => setDirection('buy')}
            className={`h-10 rounded-lg text-sm font-semibold flex items-center justify-center gap-1 transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300/50 ${
              direction === 'buy'
                ? 'bg-rose-500 text-white shadow-sm'
                : 'border border-rose-400/25 bg-rose-500/5 text-rose-300 hover:bg-rose-500/15'
            }`}
          >
            <ArrowUpRight className="size-4" />
            买入
          </button>
          <button
            type="button"
            onClick={() => setDirection('sell')}
            className={`h-10 rounded-lg text-sm font-semibold flex items-center justify-center gap-1 transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300/50 ${
              direction === 'sell'
                ? 'bg-emerald-600 text-white shadow-sm'
                : 'border border-emerald-400/25 bg-emerald-500/5 text-emerald-300 hover:bg-emerald-500/15'
            }`}
          >
            <ArrowDownRight className="size-4" />
            卖出
          </button>
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <label className="text-xs text-muted-foreground">
              交易金额（{selectedPair.base}）
            </label>
            <div className="flex gap-1">
              {[100, 500, 1000, 5000].map((v) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => setAmount(String(v))}
                  className="text-[10px] px-1.5 py-0.5 rounded bg-muted/50 hover:bg-muted text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300/50"
                >
                  {v}
                </button>
              ))}
            </div>
          </div>
          <div className="relative">
            <Input
              type="number"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="h-10 pr-12 font-medium tabular-nums"
            />
            <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">
              {selectedPair.base}
            </span>
          </div>
        </div>

        <div className="flex items-center justify-between text-xs text-muted-foreground px-1">
          <span>
            {direction === 'buy' ? '做多' : '做空'} {amount}{' '}
            {selectedPair.base}
          </span>
          <span className="text-foreground/70">
            约 ${orderNotionalUsd.toLocaleString()} 等值
          </span>
        </div>

        {/* 梭哈快捷操作：仅开跑后出现，避免与下单按钮的禁用态重复 */}
        {simStarted && (
          <button
            type="button"
            onClick={() => setShowAllInConfirm(true)}
            className={`w-full h-9 text-xs font-semibold rounded-lg border transition-all mb-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300/50 ${
              direction === 'buy'
                ? 'border-rose-500/30 bg-rose-500/5 text-rose-300 hover:bg-rose-500/10'
                : 'border-emerald-500/30 bg-emerald-500/5 text-emerald-300 hover:bg-emerald-500/10'
            }`}
          >
            {direction === 'buy'
              ? `🔥 梭哈 · 全仓买入（可用 $${availableBalance.toFixed(2)}）`
              : `🔥 梭哈 · 全部平仓（${positions.length} 笔持仓）`}
          </button>
        )}

        {simStarted ? (
          <Button
            type="submit"
            className={`w-full h-11 font-semibold ${
              direction === 'buy'
                ? 'bg-rose-500 hover:bg-rose-600'
                : 'bg-emerald-600 hover:bg-emerald-700'
            }`}
          >
            {direction === 'buy' ? '买入' : '卖出'} {selectedPair.base}
          </Button>
        ) : (
          <Button
            type="button"
            onClick={handleStartSimulation}
            className="w-full h-11 font-semibold bg-cyan-500 hover:bg-cyan-400 text-slate-950"
          >
            开始模拟，解锁下单
          </Button>
        )}
      </form>
    </div>
  );
}
