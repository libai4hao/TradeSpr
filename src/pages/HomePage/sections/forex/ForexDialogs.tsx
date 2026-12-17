import { Flame, Landmark, Trophy, AlertTriangle, RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { formatSignedUsd, pnlTone } from './format';
import { ReportDetail } from './ForexRows';
import type { ForexSimulationController } from './useForexSimulation';

/** FX 模拟弹窗组：梭哈确认、虚拟银行贷款、模拟结算报告。 */
export default function ForexDialogs({ ctrl }: { ctrl: ForexSimulationController }) {
  const {
    showAllInConfirm,
    setShowAllInConfirm,
    showLoanDialog,
    setShowLoanDialog,
    reportDialogOpen,
    setReportDialogOpen,
    direction,
    selectedPair,
    prices,
    availableBalance,
    allInBaseAmount,
    positions,
    account,
    loanAmount,
    setLoanAmount,
    loanRate,
    currentReport,
    timelineEnded,
    handleAllInBuy,
    handleAllInSell,
    handleApplyLoan,
    handleNewSimulation,
  } = ctrl;

  return (
    <>
      {/* 梭哈确认弹窗 */}
      <Dialog open={showAllInConfirm} onOpenChange={setShowAllInConfirm}>
        <DialogContent className="fx-surface sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Flame className="size-5 text-orange-600" />
              确认梭哈操作
            </DialogTitle>
          </DialogHeader>
          <div className="py-4 space-y-3">
            {direction === 'buy' ? (
              <>
                <p className="text-sm text-foreground">
                  将使用账户<strong>全部可用余额</strong>一次性买入{' '}
                  <span className="font-semibold">{selectedPair.base}/{selectedPair.quote}</span>。
                </p>
                <div className="bg-muted/40 rounded-lg p-3 text-sm space-y-1.5">
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">可用余额</span>
                    <span className="font-semibold tabular-nums">${availableBalance.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">当前价格</span>
                    <span className="tabular-nums">
                      {(prices[selectedPair.symbol] ?? selectedPair.basePrice).toFixed(selectedPair.pip >= 0.01 ? 2 : 4)}
                    </span>
                  </div>
                  <div className="flex justify-between pt-1.5 border-t border-border/40">
                    <span className="text-muted-foreground">预计买入</span>
                    <span className="font-semibold text-rose-300 tabular-nums">
                      {allInBaseAmount.toFixed(2)} {selectedPair.base}
                    </span>
                  </div>
                </div>
                <p className="text-xs text-destructive flex items-start gap-1.5">
                  <AlertTriangle className="size-4 shrink-0 mt-0.5" />
                  梭哈有风险，全仓买入后价格波动将直接影响全部资金，请谨慎操作。
                </p>
              </>
            ) : (
              <>
                <p className="text-sm text-foreground">
                  将一次性<strong>平掉全部持仓</strong>（{positions.length} 笔），立即结算所有浮动盈亏。
                </p>
                <div className="bg-muted/40 rounded-lg p-3 text-sm space-y-1.5">
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">持仓数量</span>
                    <span className="font-semibold tabular-nums">{positions.length} 笔</span>
                  </div>
                  <div className="flex justify-between pt-1.5 border-t border-border/40">
                    <span className="text-muted-foreground">预计浮动盈亏</span>
                    <span
                      className={`font-semibold tabular-nums ${pnlTone(account.floatingPnL)}`}
                    >
                      {formatSignedUsd(account.floatingPnL)}
                    </span>
                  </div>
                </div>
                <p className="text-xs text-muted-foreground">
                  平仓后所有持仓将转入历史记录，盈亏计入已实现损益。
                </p>
              </>
            )}
          </div>
          <div className="flex gap-2">
            <DialogClose asChild>
              <Button variant="outline" className="flex-1">
                取消
              </Button>
            </DialogClose>
            <Button
              className={`flex-1 ${
                direction === 'buy' ? 'bg-rose-500 hover:bg-rose-600' : 'bg-emerald-600 hover:bg-emerald-700'
              }`}
              onClick={direction === 'buy' ? handleAllInBuy : handleAllInSell}
            >
              确认{direction === 'buy' ? '全仓买入' : '全部平仓'}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* 贷款申请弹窗 */}
      <Dialog open={showLoanDialog} onOpenChange={setShowLoanDialog}>
        <DialogContent className="fx-surface sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Landmark className="size-5 text-amber-300" />
              虚拟银行贷款
            </DialogTitle>
            <DialogDescription>
              申请虚拟银行贷款，增加可用交易资金。按模拟时间计息，结算自动扣除本金 + 利息。
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-2">
              <label className="text-sm font-medium">贷款金额（美元）</label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground text-sm">$</span>
                <Input
                  type="number"
                  value={loanAmount}
                  onChange={(e) => setLoanAmount(e.target.value)}
                  className="pl-7"
                  min={100}
                  max={100000}
                  step={1000}
                />
              </div>
              <div className="flex gap-2 flex-wrap">
                {[1000, 5000, 10000, 25000, 50000].map((v) => (
                  <button
                    key={v}
                    onClick={() => setLoanAmount(String(v))}
                    className={`px-2 py-1 text-xs rounded-md border transition-colors ${
                      loanAmount === String(v)
                        ? 'bg-primary/10 border-primary/30 text-primary'
                        : 'border-border/40 hover:bg-muted/50 text-muted-foreground'
                    }`}
                  >
                    ${v.toLocaleString()}
                  </button>
                ))}
              </div>
            </div>
            <div className="rounded-lg bg-amber-500/5 border border-amber-400/30 p-3 space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-muted-foreground">贷款本金</span>
                <span className="font-medium tabular-nums">${parseFloat(loanAmount || '0').toLocaleString()}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">年利率</span>
                <span className="font-medium tabular-nums">{(loanRate * 100).toFixed(0)}%</span>
              </div>
              <div className="flex justify-between border-t border-amber-400/25 pt-2">
                <span className="text-muted-foreground">满 1 年应还</span>
                <span className="font-semibold text-rose-300 tabular-nums">
                  ${(parseFloat(loanAmount || '0') * (1 + loanRate)).toLocaleString(undefined, { maximumFractionDigits: 2 })}
                </span>
              </div>
              <div className="text-[11px] leading-relaxed text-muted-foreground">
                实际按模拟时间计息，结算自动扣除；不足 1 天按 1 天计。
              </div>
            </div>
          </div>
          <div className="flex gap-2 justify-end">
            <Button variant="outline" size="sm" onClick={() => setShowLoanDialog(false)}>
              取消
            </Button>
            <Button size="sm" onClick={handleApplyLoan}>
              确认申请
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* 结算报告弹窗 */}
      <Dialog open={reportDialogOpen} onOpenChange={setReportDialogOpen}>
        <DialogContent className="fx-surface sm:max-w-md">
          {currentReport && (
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <Trophy className="size-5 text-primary" />
                模拟结算报告
              </DialogTitle>
              <DialogDescription>
                {currentReport.reason === 'margin_call'
                  ? '账户已爆仓，模拟被迫结束'
                  : timelineEnded || currentReport.reason === 'timeline_end'
                    ? '虚拟时间线已经结束，回到现实 🎬'
                    : '本轮模拟已结束'}
              </DialogDescription>
            </DialogHeader>
          )}
          {currentReport && <ReportDetail report={currentReport} />}
          <div className="flex gap-2 mt-4">
            <Button
              variant="outline"
              onClick={() => setReportDialogOpen(false)}
              className="flex-1"
            >
              关闭
            </Button>
            <Button onClick={handleNewSimulation} className="flex-1">
              <RotateCcw className="size-4 mr-1.5" />
              新一轮模拟
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}