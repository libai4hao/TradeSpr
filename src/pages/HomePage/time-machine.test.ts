import { describe, expect, it } from 'vitest';
import { TIMELINES } from '@/data/forex-trading';
import {
  TIME_MACHINE_NODES,
  computeNodeSimTime,
  findTimeMachineNode,
  findTimelineById,
  resolveNodeTimelineId,
} from './time-machine';

describe('time-machine 节点与时间线', () => {
  it('不再包含已注释的死节点 1h / 6h', () => {
    expect(findTimeMachineNode('1h')).toBeUndefined();
    expect(findTimeMachineNode('6h')).toBeUndefined();
  });

  it('每个年份节点都有独立 timeline，且 startYear 与目标年份一致、时长明确、新闻锚点落在区间内', () => {
    const yearNodes = TIME_MACHINE_NODES.filter((n) => n.targetYear !== undefined);
    expect(yearNodes.map((n) => n.targetYear).sort()).toEqual([2006, 2010, 2012, 2015, 2020]);

    for (const node of yearNodes) {
      const timelineId = resolveNodeTimelineId(node);
      expect(timelineId).not.toBe('current');
      const timeline = findTimelineById(timelineId);
      expect(timeline).toBeDefined();
      if (timelineId.startsWith('year-')) {
        // 新增的 2006 / 2010 / 2012 时间线起点即目标年份
        expect(timeline!.startYear).toBe(node.targetYear);
      } else {
        // 既有历史时间线（2014 起覆盖 2015、2020 起覆盖 2020）目标年份需落在区间内
        const endYear = timeline!.startYear + timeline!.durationDays / 365;
        expect(node.targetYear!).toBeGreaterThanOrEqual(timeline!.startYear);
        expect(node.targetYear!).toBeLessThanOrEqual(endYear);
      }
      expect(timeline!.durationDays).toBeGreaterThan(0);
      expect(timeline!.news.length).toBeGreaterThan(0);
      for (const news of timeline!.news) {
        expect(news.dayOffset).toBeGreaterThanOrEqual(0);
        expect(news.dayOffset).toBeLessThan(timeline!.durationDays);
      }

      // 落点就在该时间线起点，进度从 0% 开始，终点是时间线终点而不是「今天」
      const simTime = computeNodeSimTime(node, timeline!, new Date('2026-12-17T00:00:00Z'));
      expect(simTime).toEqual(new Date(node.targetYear!, 0, 1));
    }
  });

  it('2006 / 2010 / 2012 分别有自己的 timeline，不再硬塞进 current', () => {
    const ids = ['y2006', 'y2010', 'y2012'].map((id) =>
      resolveNodeTimelineId(findTimeMachineNode(id)!),
    );
    expect(ids).toEqual(['year-2006', 'year-2010', 'year-2012']);
    for (const id of ids) {
      expect(TIMELINES.some((t) => t.id === id)).toBe(true);
    }
  });

  it('近期节点留在 current 时间线，按偏移量回推模拟时间', () => {
    const now = new Date('2026-12-17T08:00:00Z');
    const current = findTimelineById('current')!;
    expect(computeNodeSimTime(findTimeMachineNode('7d')!, current, now)).toEqual(
      new Date(now.getTime() - 168 * 3600 * 1000),
    );
    expect(computeNodeSimTime(findTimeMachineNode('now')!, current, now)).toEqual(now);
  });

  it('独立时间线的非年份节点取终点前 7 天', () => {
    const timeline = findTimelineById('fx-warrior')!;
    const simTime = computeNodeSimTime(
      { id: 'custom', label: 'x', group: 'g', timelineId: 'fx-warrior' },
      timeline,
      new Date(),
    );
    const start = new Date(timeline.startYear, 0, 1).getTime();
    expect(simTime.getTime()).toBe(start + (timeline.durationDays - 7) * 86400000);
  });

  it('current 时间线的新闻锚点落在默认 7 天进度窗口内', () => {
    const current = findTimelineById('current')!;
    for (const news of current.news) {
      expect(news.dayOffset).toBeGreaterThanOrEqual(0);
      expect(news.dayOffset).toBeLessThanOrEqual(7);
    }
  });
});