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
  Trophy,
  FastForward,
  Wallet,
  Layers,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import MusicPanel from './MusicPanel';
import OrderForm from './OrderForm';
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
    activeTab,
    setActiveTab,
    availableBalance,
    profitPct,
    account,
    positions,
    history,
    reports,
    loanSummary,
    loanRate,
    handleRepayAllLoans,
    handleClosePosition,
    handleStartSimulation,
    handleEndSimulation,
    handleSkipToEnd,
    setShowLoanDialog,
    setCurrentReport,
    setReportDialogOpen,
    musicPlaying,
    showMusicPanel,
    setShowMusicPanel,
    currentTrack,
    handleMusicToggle,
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
            <MusicPanel ctrl={ctrl} />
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
            <OrderForm ctrl={ctrl} simStarted={simStarted} />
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
