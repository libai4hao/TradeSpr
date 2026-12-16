import { describe, expect, it } from 'vitest';
import { DAY_MS, resolveSimulationStart } from './start-simulation';

const now = new Date('2026-12-17T08:00:00Z');
const end = new Date('2026-12-20T00:00:00Z');

describe('resolveSimulationStart', () => {
  it('正常起点（未结算、未到终点）：沿用当前 simTime，不重启', () => {
    const simTime = new Date('2026-12-15T00:00:00Z');
    const plan = resolveSimulationStart({
      simTime,
      timelineId: 'current',
      timelineEndMs: end.getTime(),
      settled: false,
      now,
    });
    expect(plan.restart).toBe(false);
    expect(plan.startTime).toEqual(simTime);
  });

  it('「现在」节点停在终点：current 时间线重启到「现在往前 7 天」并重置', () => {
    const plan = resolveSimulationStart({
      simTime: new Date(end.getTime()),
      timelineId: 'current',
      timelineEndMs: end.getTime(),
      settled: false,
      now,
    });
    expect(plan.restart).toBe(true);
    expect(plan.startTime.getTime()).toBe(now.getTime() - 7 * DAY_MS);
  });

  it('独立历史时间线停在终点：重启到「时间线终点往前 7 天」，与真实当前时间无关', () => {
    const plan = resolveSimulationStart({
      simTime: new Date(end.getTime() + 123),
      timelineId: 'year-2010',
      timelineEndMs: end.getTime(),
      settled: false,
      now,
    });
    expect(plan.restart).toBe(true);
    expect(plan.startTime.getTime()).toBe(end.getTime() - 7 * DAY_MS);
  });

  it('本轮已结算但 simTime 仍在窗口内：同样重启，不沿用已结算的起点', () => {
    const plan = resolveSimulationStart({
      simTime: new Date('2026-12-15T00:00:00Z'),
      timelineId: 'current',
      timelineEndMs: end.getTime(),
      settled: true,
      now,
    });
    expect(plan.restart).toBe(true);
    expect(plan.startTime.getTime()).toBe(now.getTime() - 7 * DAY_MS);
  });
});