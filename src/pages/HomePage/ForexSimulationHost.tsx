import { lazy, Suspense, useEffect, useRef } from 'react';
import TimeMachinePanel from './TimeMachinePanel';
import { useForexSimulation } from './sections/forex/useForexSimulation';
import type { useTimeMachine } from './useTimeMachine';
import { saveSimulationSnapshot, type PersistedSimulation } from './simulation-persistence';

const ForexTradingSection = lazy(() => import('./sections/ForexTradingSection'));

interface ForexSimulationHostProps {
  tm: ReturnType<typeof useTimeMachine>;
  active: boolean;
  onStartSimulation: (startTime: Date) => void;
}

/**
 * FX 模拟常驻宿主：hook 在 HomePage 层始终挂载，切 Tab 只卸载视图。
 * 这样账户/持仓/战报不会因为 activeTab 变化而清零，时钟与账户也仍在同一棵树里。
 */
export default function ForexSimulationHost({
  tm,
  active,
  onStartSimulation,
}: ForexSimulationHostProps) {
  const {
    simTime,
    isRunning,
    simStarted,
    timelineId,
    timeMachineId,
    timelineStartMs,
    timelineEndMs,
    progressStartMs,
    isTimeTraveling,
    initialBalance,
  } = tm;

  const ctrl = useForexSimulation({
    simTime,
    isRunning,
    timelineId,
    timelineStartMs,
    timelineEndMs,
    // 新闻「第 N 天」以本次模拟起点为基准：current 用进度窗口起点，独立时间线用时间线起点
    newsAnchorMs: timelineId === 'current' ? progressStartMs : timelineStartMs,
    simStarted,
    initialBalance,
    anchorEnabled:
      timeMachineId === 'now' || timeMachineId === '7d' || timeMachineId === '1d',
    onTimelineChange: tm.handleTimelineChange,
    onStartSimulation,
    onPauseSimulation: tm.onPauseSimulation,
    onEndSimulation: tm.onEndSimulation,
    onInitialBalanceChange: tm.onInitialBalanceChange,
    onSkipToEnd: tm.handleSkipToEnd,
  });

  const {
    account,
    positions,
    history,
    loans,
    equityEvents,
    reports,
    frozenAnchor,
    getEquityCurve,
    settlementStartedRef,
  } = ctrl;
  const snapshotRef = useRef<PersistedSimulation | null>(null);

  useEffect(() => {
    snapshotRef.current = {
      version: 1,
      savedAt: Date.now(),
      sim: {
        simTimeMs: tm.simTime.getTime(),
        currentTimeMs: tm.currentTimeMs,
        speed: tm.speed,
        simStarted: tm.simStarted,
        initialBalance: tm.initialBalance,
        timeMachineId: tm.timeMachineId,
        timelineId: tm.timelineId,
        simStartTimeMs: tm.simStartTime?.getTime() ?? null,
        settled: settlementStartedRef.current,
      },
      fx: {
        account,
        positions,
        history,
        loans,
        equityEvents,
        reports,
        frozenAnchor,
        equityCurve: getEquityCurve(),
      },
    };
  }, [
    tm.simTime,
    tm.currentTimeMs,
    tm.speed,
    tm.simStarted,
    tm.initialBalance,
    tm.timeMachineId,
    tm.timelineId,
    tm.simStartTime,
    account,
    positions,
    history,
    loans,
    equityEvents,
    reports,
    frozenAnchor,
    getEquityCurve,
    settlementStartedRef,
  ]);

  useEffect(() => {
    const save = () => {
      if (snapshotRef.current) saveSimulationSnapshot(snapshotRef.current);
    };
    const timer = window.setInterval(save, 5000);
    const onPageHide = () => save();
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') save();
    };
    window.addEventListener('pagehide', onPageHide);
    document.addEventListener('visibilitychange', onVisibility);
    save();
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('pagehide', onPageHide);
      document.removeEventListener('visibilitychange', onVisibility);
      save();
    };
  }, []);

  if (!active) return null;

  return (
    <div
      className="fx-cockpit relative isolate overflow-hidden rounded-2xl border border-white/10 p-3 md:p-4"
      style={{ boxShadow: '0 30px 70px -32px rgba(2, 6, 23, 0.6)' }}
    >
      <div className="relative z-10 space-y-4">
        {tm.restoredFromStorage && !isRunning && (
          <div className="rounded-lg border border-cyan-400/25 bg-cyan-500/10 px-3 py-2 text-xs text-cyan-100">
            已恢复上一局（暂停）· 点击「继续」接着跑
          </div>
        )}
        <TimeMachinePanel tm={tm} />
        <Suspense
          fallback={
            <div className="py-10 text-center text-sm text-muted-foreground">加载中...</div>
          }
        >
          <ForexTradingSection
            ctrl={ctrl}
            simStarted={simStarted}
            isRunning={isRunning}
            isTimeTraveling={isTimeTraveling}
            initialBalance={initialBalance}
            onInitialBalanceChange={tm.onInitialBalanceChange}
            onPauseSimulation={tm.onPauseSimulation}
          />
        </Suspense>
      </div>
    </div>
  );
}
