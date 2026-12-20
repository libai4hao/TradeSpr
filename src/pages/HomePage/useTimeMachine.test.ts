// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, renderHook } from '@testing-library/react';
import { useTimeMachine } from './useTimeMachine';
import { DEFAULT_SPEED, SPEED_OPTIONS } from './time-machine';

const DAY = 86400000;

describe('useTimeMachine', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-17T04:00:00Z'));
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it('初始落在 current 时间线的 7 天窗口：进度 0%，只展示窗口内的新闻锚点', () => {
    const { result } = renderHook(() => useTimeMachine());

    expect(result.current.timelineId).toBe('current');
    expect(result.current.timeMachineId).toBe('7d');
    expect(result.current.simStarted).toBe(false);
    expect(result.current.isRunning).toBe(false);
    expect(result.current.simTime.getTime()).toBe(Date.now() - 7 * DAY);
    expect(result.current.timelineProgress).toBe(0);
    expect(result.current.timelineNews.map((n) => n.dayOffset)).toEqual([1, 3, 5, 6]);
    expect(result.current.simStatus.label).toBe('待启动');
  });

  it('默认 3600x：7 天窗口 168 秒（约 2.8 分钟）走完，新增 900x / 3600x / 14400x 档位', () => {
    const values = SPEED_OPTIONS.map((s) => s.value);
    expect(values).toEqual(expect.arrayContaining([900, 3600, 14400]));
    expect(DEFAULT_SPEED).toBe(3600);

    const { result } = renderHook(() => useTimeMachine());
    const start = new Date(result.current.simTime);
    const endMs = result.current.timelineEndMs;
    act(() => result.current.onStartSimulation(start));
    expect(result.current.speed).toBe(3600);

    act(() => {
      vi.advanceTimersByTime(168000);
    });
    expect(result.current.simTime.getTime()).toBe(endMs);
  });

  it('跳到 2010 年：落入独立 timeline，进度窗口是 2010 全年，新闻锚点齐全', () => {
    const { result } = renderHook(() => useTimeMachine());

    act(() => result.current.handleTimeTravel('y2010'));

    const start2010 = new Date(2010, 0, 1).getTime();
    expect(result.current.timelineId).toBe('year-2010');
    expect(result.current.timeMachineId).toBe('y2010');
    expect(result.current.simTime.getTime()).toBe(start2010);
    expect(result.current.progressStartMs).toBe(start2010);
    expect(result.current.timelineEndMs).toBe(start2010 + 365 * DAY);
    expect(result.current.timelineProgress).toBe(0);
    expect(result.current.timelineNews).toHaveLength(3);
    expect(result.current.activeNews).toBeNull();
    expect(result.current.isWarping).toBe(true);

    act(() => {
      vi.advanceTimersByTime(900);
    });
    expect(result.current.isWarping).toBe(false);
  });

  it('跳到 2015 年：独立 timeline 从 2015-01-01 开始，进度 0%', () => {
    const { result } = renderHook(() => useTimeMachine());

    act(() => result.current.handleTimeTravel('y2015'));

    expect(result.current.timelineId).toBe('year-2015');
    expect(result.current.simTime.getTime()).toBe(new Date(2015, 0, 1).getTime());
    expect(result.current.timelineProgress).toBe(0);
  });

  it('开始模拟后固定窗口并推进进度；暂停不改写窗口；结束后回到待启动', () => {
    const { result } = renderHook(() => useTimeMachine());
    const start = new Date(result.current.simTime);
    const endMs = result.current.timelineEndMs;

    act(() => result.current.onStartSimulation(start));
    expect(result.current.simStarted).toBe(true);
    expect(result.current.isRunning).toBe(true);
    expect(result.current.simStartTime?.getTime()).toBe(start.getTime());
    expect(result.current.timelineEndMs).toBe(endMs);
    expect(result.current.timelineEndMs - result.current.progressStartMs).toBe(7 * DAY);
    expect(result.current.simStatus.label).toBe('运行中');

    act(() => {
      vi.advanceTimersByTime(6000);
    });
    expect(result.current.speed).toBe(DEFAULT_SPEED);
    expect(result.current.simTime.getTime()).toBe(start.getTime() + 6000 * DEFAULT_SPEED);
    expect(result.current.timelineProgress).toBeCloseTo(
      ((6000 * DEFAULT_SPEED) / (7 * DAY)) * 100,
      6,
    );

    // 暂停后再点开始：不能改写起点和终点
    act(() => result.current.onPauseSimulation());
    expect(result.current.isRunning).toBe(false);
    expect(result.current.simStatus.label).toBe('已暂停');
    act(() => {
      vi.advanceTimersByTime(6000);
    });
    expect(result.current.simTime.getTime()).toBe(start.getTime() + 6000 * DEFAULT_SPEED);

    act(() => result.current.onStartSimulation(new Date(result.current.simTime)));
    expect(result.current.simStartTime?.getTime()).toBe(start.getTime());
    expect(result.current.timelineEndMs - result.current.progressStartMs).toBe(7 * DAY);

    act(() => result.current.onEndSimulation());
    expect(result.current.simStarted).toBe(false);
    expect(result.current.isRunning).toBe(false);
    expect(result.current.simStartTime).toBeNull();
    expect(result.current.simStatus.label).toBe('待启动');
  });

  it('模拟中（已开始）禁止切换时间线/时光机节点', () => {
    const { result } = renderHook(() => useTimeMachine());
    act(() => result.current.onStartSimulation(new Date(result.current.simTime)));

    act(() => result.current.handleTimelineChange('year-2010'));
    act(() => result.current.handleTimeTravel('y2006'));
    expect(result.current.timelineId).toBe('current');
    expect(result.current.timeMachineId).toBe('7d');
  });

  it('未开始时切换时间线：独立时间线落在起点，回「现在」回到当前时间线终点', () => {
    const { result } = renderHook(() => useTimeMachine());

    act(() => result.current.handleTimelineChange('year-2010'));
    const start2010 = new Date(2010, 0, 1).getTime();
    expect(result.current.timelineId).toBe('year-2010');
    expect(result.current.timeMachineId).toBe('');
    expect(result.current.simTime.getTime()).toBe(start2010);

    act(() => result.current.handleReturnToNow());
    expect(result.current.timelineId).toBe('current');
    expect(result.current.timeMachineId).toBe('now');
    expect(result.current.simTime.getTime()).toBe(Date.now());
  });

  it('暂停/停在终点时允许同时间线重置，不同时间线仍锁定（M2）', () => {
    const { result } = renderHook(() => useTimeMachine());
    const start = new Date(result.current.simTime);
    act(() => result.current.onStartSimulation(start));
    act(() => result.current.handleSkipToEnd());
    expect(result.current.simTime.getTime()).toBe(result.current.timelineEndMs);
    expect(result.current.simStarted).toBe(true);

    // 同时间线在终点：允许重置为新 7 天窗口
    act(() => result.current.handleTimelineChange('current'));
    expect(result.current.timelineId).toBe('current');
    expect(result.current.simTime.getTime()).toBe(Date.now() - 7 * DAY);
    expect(result.current.timelineProgress).toBe(0);
    expect(result.current.simStartTime).toBeNull();
    expect(result.current.simStarted).toBe(true);

    // 不同时间线在模拟中仍锁定
    act(() => result.current.handleTimelineChange('year-2010'));
    expect(result.current.timelineId).toBe('current');
  });

  it('终点重置后再开始会补记起点（M2 续）', () => {
    const { result } = renderHook(() => useTimeMachine());
    act(() => result.current.onStartSimulation(new Date(result.current.simTime)));
    act(() => result.current.handleSkipToEnd());
    act(() => result.current.handleTimelineChange('current'));
    expect(result.current.simStartTime).toBeNull();

    const restartedAt = new Date(result.current.simTime);
    act(() => result.current.onStartSimulation(restartedAt));
    expect(result.current.simStartTime?.getTime()).toBe(restartedAt.getTime());
    expect(result.current.isRunning).toBe(true);
  });

  it('跳到终点：独立时间线落在终点并恢复运行（已启动且暂停时）', () => {
    const { result } = renderHook(() => useTimeMachine());
    act(() => result.current.handleTimeTravel('y2010'));
    act(() => result.current.onStartSimulation(new Date(result.current.simTime)));
    act(() => result.current.onPauseSimulation());

    act(() => result.current.handleSkipToEnd());
    expect(result.current.simTime.getTime()).toBe(result.current.timelineEndMs);
    expect(result.current.isRunning).toBe(true);
    expect(result.current.timelineNews).toHaveLength(3);
  });
});