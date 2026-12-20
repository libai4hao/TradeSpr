import { TIMELINES, type ITimeline } from '@/data/forex-trading';

/**
 * 时光机节点与时间线解析（纯函数，便于单测）。
 * 节点自带 timelineId：不再用「currentTlIds 集合 + tlMap 映射」两套 ID 规则互相覆盖。
 * 年份节点（2006 / 2010 / 2012 / 2015 / 2020）各自落到独立时间线，进度条与新闻锚点都在该时间线内。
 */
export interface TimeMachineNode {
  id: string;
  label: string;
  group: string;
  offsetHours?: number;
  offsetDays?: number;
  /** 年份级节点落到对应年份 1 月 1 日 */
  targetYear?: number;
  /** 节点所属时间线；缺省为 current */
  timelineId?: string;
}

export const TIME_MACHINE_NODES: TimeMachineNode[] = [
  { id: 'now', label: '现在', offsetHours: 0, group: '现在' },
  { id: '1d', label: '1 天前', offsetHours: -24, group: '近期' },
  { id: '7d', label: '7 天前', offsetHours: -168, group: '近期' },
  { id: '15d', label: '15 天前', offsetDays: -15, group: '近期' },
  { id: '1m', label: '1 个月前', offsetDays: -30, group: '近期' },
  { id: '2m', label: '2 个月前', offsetDays: -60, group: '中期' },
  { id: '3m', label: '3 个月前', offsetDays: -90, group: '中期' },
  { id: '6m', label: '半年前', offsetDays: -180, group: '中期' },
  { id: '1y', label: '1 年前', offsetDays: -365, group: '历史' },
  { id: 'y5y', label: '5 年前', offsetDays: -5 * 365, group: '历史深处' },
  { id: 'y10y', label: '10 年前', offsetDays: -10 * 365, group: '历史深处' },
  { id: 'y2020', label: '2020 年', targetYear: 2020, timelineId: 'volatility-king', group: '历史深处' },
  { id: 'y2015', label: '2015 年', targetYear: 2015, timelineId: 'year-2015', group: '历史深处' },
  { id: 'y2012', label: '2012 年', targetYear: 2012, timelineId: 'year-2012', group: '历史深处' },
  { id: 'y2010', label: '2010 年', targetYear: 2010, timelineId: 'year-2010', group: '历史深处' },
  { id: 'y2006', label: '2006 年', targetYear: 2006, timelineId: 'year-2006', group: '历史深处' },
];

/** 默认倍速：1 秒 = 1 小时，7 天窗口约 2.8 分钟走完（满足“一局 3–10 分钟”） */
export const DEFAULT_SPEED = 3600;

export const SPEED_OPTIONS = [
  { value: 1, label: '1x', type: 'normal' },
  { value: 2, label: '2x', type: 'normal' },
  { value: 5, label: '5x', type: 'normal' },
  { value: 10, label: '10x', type: 'normal' },
  { value: 30, label: '30x', type: 'normal' },
  { value: 60, label: '60x', type: 'normal' },
  // 900x = 1 秒 15 分钟（7 天 ≈ 11 分钟）；3600x = 1 秒 1 小时；14400x = 1 秒 4 小时（7 天 ≈ 42 秒）
  { value: 900, label: '900x', type: 'normal' },
  { value: 3600, label: '3600x', type: 'normal' },
  { value: 14400, label: '14400x', type: 'normal' },
  // 超光速档按真实耗时标注，不再写“一眼”
  { value: 525600, label: '1分钟=1年', type: 'hyper' },
  { value: 5256000, label: '1分钟=10年', type: 'warp' },
];

export function findTimeMachineNode(id: string): TimeMachineNode | undefined {
  return TIME_MACHINE_NODES.find((n) => n.id === id);
}

export function resolveNodeTimelineId(node: TimeMachineNode): string {
  return node.timelineId ?? 'current';
}

export function findTimelineById(id: string): ITimeline | undefined {
  return TIMELINES.find((t) => t.id === id);
}

/**
 * 计算节点对应的模拟时间：
 * - current 时间线：按 offsetHours / offsetDays 从 now 回推（年份节点不会落到 current）
 * - 独立时间线：从时间线起点起算；年份节点钳制在 [起点, 终点-1天]，其余节点取时间线起点
 */
export function computeNodeSimTime(node: TimeMachineNode, timeline: ITimeline, now: Date): Date {
  if (resolveNodeTimelineId(node) === 'current') {
    if (node.targetYear !== undefined) return new Date(node.targetYear, 0, 1);
    const offsetMs =
      node.offsetHours !== undefined
        ? node.offsetHours * 3600 * 1000
        : (node.offsetDays ?? 0) * 86400000;
    return new Date(now.getTime() + offsetMs);
  }
  const startDate = new Date(timeline.startYear, 0, 1);
  const endDate = new Date(startDate.getTime() + timeline.durationDays * 86400000);
  if (node.targetYear !== undefined) {
    const targetMs = new Date(node.targetYear, 0, 1).getTime();
    const clampedMs = Math.min(
      Math.max(targetMs, startDate.getTime()),
      endDate.getTime() - 86400000,
    );
    return new Date(clampedMs);
  }
  return new Date(startDate.getTime());
}