import { motion, AnimatePresence } from 'framer-motion';
import {
  Globe,
  Swords,
  Target,
  Flame,
  TrendingUp,
  History as HistoryIcon,
  Landmark,
  Clock,
  Banknote,
  PlayCircle,
  PauseCircle,
  Music,
  Volume2,
  VolumeX,
  Volume1,
  Play,
  Trophy,
  FastForward,
  Wallet,
  ArrowUpRight,
  ArrowDownRight,
  Layers,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Slider } from '@/components/ui/slider';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import MiniTrendChart from '@/components/MiniTrendChart';
import { FOREX_PAIRS, MUSIC_TRACKS } from '@/data/forex-trading';
import { formatSignedPct } from './format';
import { AccountStat, EmptyState, HistoryRow, PositionRow, ReportCard } from './ForexRows';
import type { ForexSimulationController } from './useForexSimulation';

const TIMELINE_ICONS: Record<string, typeof Globe> = {
  current: Globe,
  'fx-warrior': Swords,
  'trend-hunter': Target,
  'volatility-king': Flame,
  'post-covid': TrendingUp,
  'year-2006': HistoryIcon,
  'year-2010': Landmark,
  'year-2012': Landmark,
  'year-2015': Landmark,
};

interface TradeCardProps {
  ctrl: ForexSimulationController;
  simStarted: boolean;
  isRunning: boolean;
  isTimeTraveling: boolean;
  initialBalance: number;
  onInitialBalanceChange: (val: number) => void;
  onPauseSimulation: () => void;
}

/** FX 模拟主交易卡：时间线头卡 + 音乐/结束控制 + 账户概览 + 下单面板 + 持仓/历史/战报。 */
export default function TradeCard({
  ctrl,
  simStarted,
  isRunning,
  isTimeTraveling,
  initialBalance,
  onInitialBalanceChange,
  onPauseSimulation,
}: TradeCardProps) {
  const {
    timeline,
    selectedPair,
    selectedPairSymbol,
    setSelectedPairSymbol,
    direction,
    setDirection,
    amount,
    setAmount,
    activeTab,
    setActiveTab,
    currentPrice,
    availableBalance,
    orderNotionalUsd,
    miniChartData,
    miniTrend,
    profitPct,
    realAnchor,
    anchorEnabled,
    account,
    positions,
    history,
    reports,
    loanSummary,
    loanRate,
    handleRepayAllLoans,
    handleSubmitOrder,
    handleClosePosition,
    handleStartSimulation,
    handleEndSimulation,
    handleSkipToEnd,
    setShowAllInConfirm,
    setShowLoanDialog,
    setCurrentReport,
    setReportDialogOpen,
    musicPlaying,
    showMusicPanel,
    setShowMusicPanel,
    currentMusicId,
    currentTrack,
    volume,
    setVolume,
    musicEnabled,
    handleMusicToggle,
    handleMusicChange,
  } = ctrl;

  return (
    <Card className="border-border/40 bg-card/80 backdrop-blur-sm shadow-sm overflow-hidden">
      <div className={`px-5 py-4 border-b border-border/30 ${
        timeline.id === 'current' ? 'bg-gradient-to-r from-accent/50 to-background' : 'bg-gradient-to-r from-primary/10 via-primary/5 to-background'
      }`}>
        <div className="flex flex-wrap items-start gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className={`size-11 rounded-lg flex items-center justify-center shrink-0 ${
              timeline.id === 'current' ? 'bg-accent text-accent-foreground' : 'bg-primary/20 text-primary'
            }`}>
              {(() => {
                const Icon = TIMELINE_ICONS[timeline.id] ?? Globe;
                return <Icon className="size-5" />;
              })()}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h3 className="text-lg font-bold text-foreground">{timeline.name}</h3>
                <Badge variant="outline" className="text-[10px] h-5">
                  {timeline.regime === 'ranging' && '震荡'}
                  {timeline.regime === 'trending' && '趋势'}
                  {timeline.regime === 'volatile' && '高波动'}
                  {timeline.regime === 'crisis' && '危机'}
                </Badge>
              </div>
              <p className="text-xs text-muted-foreground mt-0.5 max-w-xl">
                {timeline.description}
              </p>
              {isTimeTraveling && !simStarted && (
                <div className="flex items-center gap-1.5 mt-1.5 text-[11px] text-purple-300 bg-purple-500/10 border border-purple-500/20 rounded-md px-2 py-0.5 w-fit">
                  <Clock className="size-3" />
                  <span>默认从时间线起点开始（第 0 天）</span>
                </div>
              )}
            </div>
          </div>

          <div className="ml-auto flex flex-wrap items-center gap-2">
            {/* 模拟未开始：展示初始资金设置 + 开始按钮 */}
            {!simStarted ? (
              <>
                <div className="flex items-center gap-2 bg-background/80 rounded-lg border border-border/40 px-3 py-1.5">
                  <Banknote className="size-3.5 text-muted-foreground" />
                  <span className="text-xs text-muted-foreground">初始资金</span>
                  <span className="text-xs font-semibold text-foreground">$</span>
                  <Input
                    type="number"
                    value={initialBalance}
                    onChange={(e) => {
                      const v = parseFloat(e.target.value);
                      if (Number.isFinite(v)) onInitialBalanceChange(v);
                    }}
                    onBlur={() => {
                      // 最低 $100：HomePage 在数值变化时夹紧到 100，失焦时兜底纠正
                      if (!Number.isFinite(initialBalance) || initialBalance < 100) {
                        onInitialBalanceChange(100);
                      }
                    }}
                    className="h-7 w-28 text-xs font-semibold tabular-nums border-0 p-0 focus-visible:ring-0 text-right"
                    min={100}
                    step={1000}
                  />
                </div>
                <Button
                  size="sm"
                  className="h-9 gap-1.5 px-4"
                  onClick={handleStartSimulation}
                >
                  <PlayCircle className="size-4" />
                  开始模拟
                </Button>
              </>
            ) : (
              <>
                {/* 贷款按钮：运行中才可申请，避免未开始时误贷后被重置清空 */}
                <Button
                  variant="outline"
                  size="sm"
                  className="h-8 gap-1 text-xs"
                  onClick={() => setShowLoanDialog(true)}
                  disabled={!isRunning}
                  title={isRunning ? '申请虚拟银行贷款' : '开始模拟后可申请贷款'}
                >
                  <Landmark className="size-3.5" />
                  虚拟银行贷款
                  {loanSummary.count > 0 && (
                    <Badge variant="secondary" className="h-4 text-[10px] ml-1">
                      {loanSummary.count}笔
                    </Badge>
                  )}
                </Button>
                <Button
                  variant={isRunning ? 'secondary' : 'default'}
                  size="sm"
                  className="h-8 gap-1"
                  onClick={isRunning ? onPauseSimulation : handleStartSimulation}
                >
                  {isRunning ? (
                    <><PauseCircle className="size-3.5" /> 暂停</>
                  ) : (
                    <><PlayCircle className="size-3.5" /> 继续</>
                  )}
                </Button>
              </>
            )}
          </div>
        </div>
      </div>

      {/* 音乐控制 + 操作按钮 */}
      <CardContent className="py-3 px-4 flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-2">
          <Music className="size-4 text-muted-foreground" />
          <span className="text-xs text-muted-foreground">沉浸音乐</span>
        </div>

        <div className="ml-auto flex items-center gap-2">
          {/* 音乐控制：点击展开音乐面板 */}
          <div className="relative">
            <div className="flex items-center gap-1.5">
              <Button
                variant="ghost"
                size="icon"
                className="h-8 w-8"
                onClick={handleMusicToggle}
                aria-label={musicPlaying ? '暂停音乐' : '播放音乐'}
                title={musicPlaying ? '暂停音乐' : '播放沉浸音乐'}
              >
                {musicPlaying ? (
                  <Volume2 className="size-4 text-primary" />
                ) : (
                  <VolumeX className="size-4 text-muted-foreground" />
                )}
              </Button>
              <Button
                variant={showMusicPanel ? 'secondary' : 'ghost'}
                size="sm"
                className="h-8 gap-1 text-xs"
                onClick={() => setShowMusicPanel((v) => !v)}
              >
                <Music className="size-3.5" />
                <span className="hidden sm:inline max-w-[80px] truncate">
                  {currentTrack.name}
                </span>
              </Button>
            </div>

            {/* 音乐选择面板 */}
            <AnimatePresence>
              {showMusicPanel && (
                <motion.div
                  initial={{ opacity: 0, y: -4, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -4, scale: 0.98 }}
                  transition={{ duration: 0.15 }}
                  className="absolute right-0 top-9 z-30 w-64 rounded-lg border border-border/40 bg-card shadow-lg p-2"
                >
                  <div className="text-[11px] font-medium text-muted-foreground px-2 py-1.5 border-b border-border/30 mb-1">
                    选择背景音乐
                  </div>
                  <div className="space-y-0.5 max-h-64 overflow-y-auto">
                    {MUSIC_TRACKS.map((track) => (
                      <button
                        key={track.id}
                        onClick={() => handleMusicChange(track.id)}
                        className={`w-full text-left px-2 py-1.5 rounded-md text-xs flex items-center gap-2 transition-colors ${
                          currentMusicId === track.id
                            ? 'bg-primary/10 text-primary'
                            : 'hover:bg-muted/50 text-foreground'
                        }`}
                      >
                        {currentMusicId === track.id && musicPlaying ? (
                          <div className="flex items-end gap-0.5 h-3">
                            <span className="w-0.5 bg-primary animate-pulse" style={{ height: '40%' }} />
                            <span className="w-0.5 bg-primary animate-pulse" style={{ height: '80%', animationDelay: '0.1s' }} />
                            <span className="w-0.5 bg-primary animate-pulse" style={{ height: '60%', animationDelay: '0.2s' }} />
                          </div>
                        ) : (
                          <Play className="size-3 text-muted-foreground/50" />
                        )}
                        <div className="flex-1 min-w-0">
                          <div className="font-medium truncate">{track.name}</div>
                          <div className="text-[10px] text-muted-foreground">
                            {track.style}
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>
                  {/* 音量 */}
                  <div className="border-t border-border/30 mt-2 pt-2 px-2">
                    <div className="flex items-center gap-2">
                      <Volume1 className="size-3 text-muted-foreground" />
                      <Slider
                        value={[volume * 100]}
                        min={0}
                        max={100}
                        step={5}
                        onValueChange={(v) => setVolume(v[0] / 100)}
                      />
                    </div>
                  </div>
                  {!musicEnabled && (
                    <p className="text-[10px] text-muted-foreground text-center px-2 pt-2 pb-1">
                      点击左侧播放按钮开启音乐，获得沉浸体验
                    </p>
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          <Button
            variant="outline"
            size="sm"
            className="h-8 text-xs gap-1"
            onClick={handleEndSimulation}
            disabled={!simStarted}
            title={simStarted ? '结束模拟并生成结算报告' : '请先点击「开始模拟」'}
          >
            <Trophy className="size-3.5" />
            结束模拟
          </Button>
          {simStarted && (
            <Button
              variant="secondary"
              size="sm"
              className="h-8 text-xs gap-1"
              onClick={handleSkipToEnd}
            >
              <FastForward className="size-3.5" />
              到达终点
            </Button>
          )}
        </div>
      </CardContent>

      {/* 分隔：交易区开始 */}
      <div className="border-t border-border/30">
        {/* 账户概览 */}
        <div className="bg-gradient-to-br from-emerald-500/10 via-background to-cyan-500/5 px-5 py-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <div className="flex items-center gap-1.5 text-sm font-medium">
                <Wallet className="size-4 text-emerald-300" />
                <span>账户概览</span>
              </div>
              <div className="mt-3 text-[11px] text-muted-foreground">累计收益率</div>
              <div
                className={`mt-1 text-5xl md:text-6xl font-bold leading-none tracking-tight tabular-nums ${
                  profitPct > 0
                    ? 'text-rose-300'
                    : profitPct < 0
                      ? 'text-emerald-300'
                      : 'text-foreground'
                }`}
              >
                {formatSignedPct(profitPct)}
              </div>
            </div>
            <div className="text-right">
              <div className="text-[11px] text-muted-foreground">初始资金</div>
              <div className="mt-1 text-sm font-semibold tabular-nums text-foreground">
                ${account.initialBalance.toLocaleString()}
              </div>
            </div>
          </div>

          <div className="mt-5 grid grid-cols-2 md:grid-cols-4 gap-3">
            <AccountStat label="账户净值" value={account.equity} large />
            <AccountStat label="可用余额" value={availableBalance} />
            <AccountStat label="浮动盈亏" value={account.floatingPnL} isPnL />
            <AccountStat label="已实现盈亏" value={account.realizedPnL} isPnL />
          </div>

          {/* 贷款信息 */}
          {loanSummary.count > 0 && (
            <div className="mt-3 pt-3 border-t border-border/30">
              <div className="flex items-center justify-between gap-2 mb-2">
                <div className="flex items-center gap-2">
                  <Landmark className="size-3.5 text-amber-300" />
                  <span className="text-xs font-medium text-amber-300">虚拟银行贷款 · {loanSummary.count} 笔</span>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  className="h-7 text-xs"
                  onClick={handleRepayAllLoans}
                >
                  归还全部贷款
                </Button>
              </div>
              <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                <div>
                  <div className="text-[11px] text-muted-foreground">贷款本金</div>
                  <div className="text-sm font-semibold tabular-nums text-amber-300">
                    ${loanSummary.totalPrincipal.toLocaleString()}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-muted-foreground">应还总额</div>
                  <div className="text-sm font-semibold tabular-nums text-rose-300">
                    ${loanSummary.totalRepay.toLocaleString()}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-muted-foreground">利率</div>
                  <div className="text-sm font-semibold tabular-nums text-muted-foreground">
                    {(loanRate * 100).toFixed(0)}%
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* 下单区 + 持仓/历史/报告 tab */}
        <div className="px-5 pb-5 space-y-5">
          <div className="grid grid-cols-1 lg:grid-cols-5 gap-5">
            {/* 下单面板 */}
            <div className="lg:col-span-2 space-y-3">
              <div className="text-sm font-medium">快速下单</div>

              {/* 货币对选择 + 迷你图 */}
              <div className="rounded-lg border border-border/40 bg-background/60 p-3 space-y-2">
                <Select
                  value={selectedPairSymbol}
                  onValueChange={setSelectedPairSymbol}
                >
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
                    className={`h-10 rounded-lg text-sm font-semibold flex items-center justify-center gap-1 transition-all ${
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
                    className={`h-10 rounded-lg text-sm font-semibold flex items-center justify-center gap-1 transition-all ${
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
                          className="text-[10px] px-1.5 py-0.5 rounded bg-muted/50 hover:bg-muted text-muted-foreground"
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
                    className={`w-full h-9 text-xs font-semibold rounded-lg border transition-all mb-2 ${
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

                <Button
                  type="submit"
                  disabled={!simStarted}
                  className={`w-full h-11 font-semibold ${
                    !simStarted
                      ? 'bg-muted text-muted-foreground'
                      : direction === 'buy'
                        ? 'bg-rose-500 hover:bg-rose-600'
                        : 'bg-emerald-600 hover:bg-emerald-700'
                  }`}
                >
                  {simStarted
                    ? `${direction === 'buy' ? '买入' : '卖出'} ${selectedPair.base}`
                    : '请先开始模拟'}
                </Button>
              </form>
            </div>

            {/* 持仓 & 历史 & 报告 */}
            <div className="lg:col-span-3">
              <Tabs
                value={activeTab}
                onValueChange={(v) => setActiveTab(v as typeof activeTab)}
              >
                <TabsList className="w-full h-9">
                  <TabsTrigger value="positions" className="flex-1 text-xs">
                    <Layers className="size-3.5 mr-1" />
                    持仓 ({positions.length})
                  </TabsTrigger>
                  <TabsTrigger value="history" className="flex-1 text-xs">
                    <HistoryIcon className="size-3.5 mr-1" />
                    历史 ({history.length})
                  </TabsTrigger>
                  <TabsTrigger value="reports" className="flex-1 text-xs">
                    <Trophy className="size-3.5 mr-1" />
                    战报 ({reports.length})
                  </TabsTrigger>
                </TabsList>

                <TabsContent value="positions" className="mt-3 space-y-2">
                  {positions.length === 0 ? (
                    <EmptyState
                      icon={<Layers className="size-8 text-muted-foreground/40" />}
                      title="暂无持仓"
                      desc="选择货币对和方向，开启第一笔模拟交易"
                    />
                  ) : (
                    positions.map((pos) => (
                      <PositionRow
                        key={pos.id}
                        position={pos}
                        onClose={() => handleClosePosition(pos.id)}
                      />
                    ))
                  )}
                </TabsContent>

                <TabsContent value="history" className="mt-3 space-y-2">
                  {history.length === 0 ? (
                    <EmptyState
                      icon={<HistoryIcon className="size-8 text-muted-foreground/40" />}
                      title="暂无交易历史"
                      desc="平仓后的交易将显示在这里"
                    />
                  ) : (
                    history.map((trade) => (
                      <HistoryRow key={trade.id} trade={trade} />
                    ))
                  )}
                </TabsContent>

                <TabsContent value="reports" className="mt-3 space-y-2">
                  {reports.length === 0 ? (
                    <EmptyState
                      icon={<Trophy className="size-8 text-muted-foreground/40" />}
                      title="暂无战报"
                      desc="结束模拟后生成结算报告，记录你的交易成绩"
                    />
                  ) : (
                    reports.map((report) => (
                      <ReportCard
                        key={report.id}
                        report={report}
                        onView={() => {
                          setCurrentReport(report);
                          setReportDialogOpen(true);
                        }}
                      />
                    ))
                  )}
                </TabsContent>
              </Tabs>
            </div>
          </div>
        </div>
      </div>
    </Card>
  );
}