import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { TIMELINES } from '@/data/forex-trading';
import { loadSimulationSnapshot } from './simulation-persistence';
import {
  DEFAULT_SPEED,
  SPEED_OPTIONS,
  computeNodeSimTime,
  findTimeMachineNode,
  findTimelineById,
  resolveNodeTimelineId,
} from './time-machine';

/**
 * FX 时光机状态机：模拟时间、倍速、时间线 / 节点切换、进度窗口与启动/暂停/结束。
 * 进度窗口口径：
 * - current：起点 = 开始模拟时刻（未开始时为当前所选节点时刻），终点 = 开始模拟时的真实时刻
 * - 独立历史时间线：起点 = 时间线 startYear-01-01，终点 = 起点 + durationDays
 */
export function useTimeMachine() {
  const restored = useMemo(() => loadSimulationSnapshot(), []);
  const restoredSim = restored?.sim;
  const restoredTimelineId = restoredSim && findTimelineById(restoredSim.timelineId)
    ? restoredSim.timelineId
    : 'current';

  const [simTime, setSimTime] = useState(() =>
    restoredSim ? new Date(restoredSim.simTimeMs) : new Date(Date.now() - 7 * 86400000),
  );
  const [currentTimeMs, setCurrentTimeMs] = useState(() =>
    restoredSim?.currentTimeMs ?? Date.now(),
  );
  const [speed, setSpeed] = useState(restoredSim?.speed ?? DEFAULT_SPEED);
  const [isRunning, setIsRunning] = useState(false);
  const [simStarted, setSimStarted] = useState(Boolean(restoredSim?.simStarted));
  const [initialBalance, setInitialBalance] = useState(restoredSim?.initialBalance ?? 10000);
  const [timeMachineId, setTimeMachineId] = useState(restoredSim?.timeMachineId ?? '7d');
  const [timelineId, setTimelineId] = useState(restoredTimelineId);
  const [simStartTime, setSimStartTime] = useState<Date | null>(() =>
    restoredSim?.simStartTimeMs ? new Date(restoredSim.simStartTimeMs) : null,
  );
  const [activeNewsId, setActiveNewsId] = useState<string | null>(null);
  const [isWarping, setIsWarping] = useState(false);
  const [restoredFromStorage, setRestoredFromStorage] = useState(Boolean(restoredSim?.simStarted));

  const currentTimeline = useMemo(
    () => findTimelineById(timelineId) ?? TIMELINES[0],
    [timelineId],
  );

  const { timelineStartMs, timelineEndMs, progressStartMs } = useMemo(() => {
    const start = new Date(currentTimeline.startYear, 0, 1).getTime();
    if (timelineId === 'current') {
      const end = currentTimeMs;
      const startMs = simStartTime
        ? simStartTime.getTime()
        : Math.min(simTime.getTime(), end);
      return {
        timelineStartMs: start,
        timelineEndMs: end,
        progressStartMs: startMs,
      };
    }
    return {
      timelineStartMs: start,
      timelineEndMs: start + currentTimeline.durationDays * 86400000,
      progressStartMs: start,
    };
  }, [currentTimeline, timelineId, currentTimeMs, simStartTime, simTime]);

  const timelineProgress = useMemo(() => {
    const total = timelineEndMs - progressStartMs;
    if (total <= 0) return 0;
    return Math.min(100, Math.max(0, ((simTime.getTime() - progressStartMs) / total) * 100));
  }, [simTime, progressStartMs, timelineEndMs]);

  // 当前进度窗口内的新闻锚点（只展示落在窗口内的节点，避免锚点被钳在边缘误导）
  const timelineNews = useMemo(() => {
    const windowDays = Math.max((timelineEndMs - progressStartMs) / 86400000, 0);
    return currentTimeline.news.filter((n) => n.dayOffset <= windowDays + 1e-9);
  }, [currentTimeline, timelineEndMs, progressStartMs]);

  // FX 模拟时间推进
  useEffect(() => {
    if (!isRunning || speed === 0 || !simStarted) return;
    const baseInterval = 2000;
    // 高频档位下限 100ms（10 帧/秒）：3600x 时每帧推进 6 分钟模拟时间，总倍率不变但少一半整页重渲染
    const tickMs = Math.max(100, baseInterval / speed);
    const simulatedDeltaMs = speed * tickMs;

    const timer = setInterval(() => {
      setSimTime((prev) => new Date(prev.getTime() + simulatedDeltaMs));
    }, tickMs);

    return () => clearInterval(timer);
  }, [isRunning, speed, simStarted]);

  // 超光速 / 一眼万年：短暂点亮流光边框（由事件触发，避免 effect 内同步 setState）
  const warpTimerRef = useRef<number | null>(null);
  const triggerWarp = useCallback(() => {
    setIsWarping(true);
    if (warpTimerRef.current) window.clearTimeout(warpTimerRef.current);
    warpTimerRef.current = window.setTimeout(() => setIsWarping(false), 900);
  }, []);

  useEffect(
    () => () => {
      if (warpTimerRef.current) window.clearTimeout(warpTimerRef.current);
    },
    [],
  );

  const handleSpeedSelect = useCallback((value: number) => {
    setSpeed(value);
    if (value >= 525600) triggerWarp();
  }, [triggerWarp]);

  // 时光机：跳转到指定历史节点（节点自带 timelineId，单一规则）
  const handleTimeTravel = useCallback((nodeId: string) => {
    if (simStarted) return;
    const node = findTimeMachineNode(nodeId);
    if (!node) return;
    const newTlId = resolveNodeTimelineId(node);
    const tl = findTimelineById(newTlId);
    if (!tl) return;

    setTimeMachineId(nodeId);
    setSimStartTime(null);
    setActiveNewsId(null);
    if (node.targetYear !== undefined) triggerWarp();

    const now = new Date();
    if (newTlId === 'current') setCurrentTimeMs(now.getTime());
    setSimTime(computeNodeSimTime(node, tl, now));
    if (newTlId !== timelineId) setTimelineId(newTlId);
  }, [simStarted, timelineId, triggerWarp]);

  const handleTimelineChange = useCallback((newTimelineId: string) => {
    // 暂停/恢复在终点时，允许同时间线重置；不同时间线仍锁定，避免模拟中偷换场景
    const atEnd = simTime.getTime() >= timelineEndMs;
    if (simStarted && !(newTimelineId === timelineId && atEnd)) return;
    setRestoredFromStorage(false);
    const timeline = findTimelineById(newTimelineId);
    if (!timeline) return;

    const startMs = new Date(timeline.startYear, 0, 1).getTime();
    const nowMs = Date.now();
    if (newTimelineId === 'current') setCurrentTimeMs(nowMs);
    setTimelineId(newTimelineId);
    setTimeMachineId(newTimelineId === 'current' ? '7d' : '');
    setSimStartTime(null);
    setActiveNewsId(null);
    // current 回到「现在往前 7 天」；独立时间线从起点开始（第 0 天），不再落在终点前 7 天
    setSimTime(new Date(newTimelineId === 'current' ? nowMs - 7 * 86400000 : startMs));
    setIsRunning(false);
  }, [simStarted, simTime, timelineEndMs, timelineId]);

  const handleReturnToNow = useCallback(() => {
    if (simStarted) return;
    setRestoredFromStorage(false);
    setTimeMachineId('now');
    setSimStartTime(null);
    setActiveNewsId(null);
    const now = new Date();
    setCurrentTimeMs(now.getTime());
    setSimTime(now);
    setTimelineId('current');
  }, [simStarted]);

  const startSimulation = useCallback((startTime: Date) => {
    setRestoredFromStorage(false);
    // 首次开始，或终点重置后 simStartTime 为空时补记起点；暂停后继续不能改写已有起点
    if (!simStarted || !simStartTime) {
      if (timelineId === 'current') setCurrentTimeMs(Date.now());
      setSimStartTime(startTime);
      setSimStarted(true);
    }
    setIsRunning(true);
  }, [simStarted, timelineId, simStartTime]);

  const pauseSimulation = useCallback(() => setIsRunning(false), []);

  const endSimulation = useCallback(() => {
    setRestoredFromStorage(false);
    setIsRunning(false);
    setSimStarted(false);
    setSimStartTime(null);
  }, []);

  const handleInitialBalanceChange = useCallback((val: number) => {
    setInitialBalance(Number.isFinite(val) ? Math.max(100, val) : 10000);
  }, []);

  const handleSkipToEnd = useCallback(() => {
    setRestoredFromStorage(false);
    const tl = findTimelineById(timelineId);
    if (!tl) return;
    let endDate: Date;
    if (timelineId === 'current') {
      endDate = new Date();
      setCurrentTimeMs(endDate.getTime());
    } else {
      const startDate = new Date(tl.startYear, 0, 1);
      endDate = new Date(startDate.getTime() + tl.durationDays * 86400000);
    }
    setSimTime(endDate);
    if (!isRunning && simStarted) setIsRunning(true);
  }, [timelineId, isRunning, simStarted]);

  const isTimeTraveling = timeMachineId !== 'now';
  const activeNews = currentTimeline.news.find((n) => n.id === activeNewsId) ?? null;
  const speedText = SPEED_OPTIONS.find((o) => o.value === speed)?.label ?? `${speed}x`;
  const simStatus = !simStarted
    ? { label: '待启动', dot: 'bg-slate-400' }
    : isRunning
      ? { label: '运行中', dot: 'bg-emerald-400' }
      : { label: '已暂停', dot: 'bg-amber-300' };

  return {
    simTime,
    currentTimeMs,
    speed,
    isRunning,
    simStarted,
    restoredFromStorage,
    initialBalance,
    timeMachineId,
    timelineId,
    simStartTime,
    activeNewsId,
    isWarping,
    currentTimeline,
    timelineStartMs,
    timelineEndMs,
    progressStartMs,
    timelineProgress,
    timelineNews,
    isTimeTraveling,
    activeNews,
    speedText,
    simStatus,
    setActiveNewsId,
    handleSpeedSelect,
    handleTimeTravel,
    handleTimelineChange,
    handleReturnToNow,
    handleSkipToEnd,
    onStartSimulation: startSimulation,
    onPauseSimulation: pauseSimulation,
    onEndSimulation: endSimulation,
    onInitialBalanceChange: handleInitialBalanceChange,
  };
}

export type TimeMachineController = ReturnType<typeof useTimeMachine>;