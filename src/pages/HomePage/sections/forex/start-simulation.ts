/**
 * 点击「开始模拟」时的起点决策（纯函数，便于单测）。
 *
 * 两种场景需要开启新一轮并重置窗口：
 * 1. 本轮已结算（爆仓 / 手动结束 / 到达终点）后再次开始；
 * 2. 当前模拟时间已在时间线终点之后（例如停在终点）。
 * 此时 current 时间线回到「现在往前 7 天」，独立历史时间线回到「终点往前 7 天」。
 * 其余情况沿用当前 simTime，不重置账户与持仓。
 */
export const RESTART_WINDOW_DAYS = 7;
export const DAY_MS = 86400000;

export interface SimulationStartInput {
  simTime: Date;
  timelineId: string;
  timelineEndMs: number;
  /** 本轮是否已结算（settlementStartedRef） */
  settled: boolean;
  now: Date;
}

export interface SimulationStartPlan {
  startTime: Date;
  /** 是否开启新一轮（需要重置账户/持仓/新闻，并重新通知时间线） */
  restart: boolean;
}

export function resolveSimulationStart({
  simTime,
  timelineId,
  timelineEndMs,
  settled,
  now,
}: SimulationStartInput): SimulationStartPlan {
  const atOrAfterEnd = simTime.getTime() >= timelineEndMs;
  if (settled || atOrAfterEnd) {
    const startTime = timelineId === 'current'
      ? new Date(now.getTime() - RESTART_WINDOW_DAYS * DAY_MS)
      : new Date(timelineEndMs - RESTART_WINDOW_DAYS * DAY_MS);
    return { startTime, restart: true };
  }
  return { startTime: simTime, restart: false };
}