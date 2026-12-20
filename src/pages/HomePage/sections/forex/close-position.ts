import type { IAccount, IClosedTrade, IPosition } from '@/data/forex-trading';

/**
 * 平仓账本口径（供「全部平仓」「单笔平仓」共用）：
 * - 余额不足时 `balance` 夹 0，shortfall 记入 `debt`，避免余额为负；
 * - 与 settle.ts 的「夹 0 + shortfall 入 debt」一致；区别是平仓不清算贷款，
 *   故 `debt` 在既有欠款上累加（settle 结算时会把 debt 重置为本次 shortfall）；
 * - `realizedPnL` 累加本次盈亏，`floatingPnL` 扣除已平仓位后的浮动；
 * - `equity = balance + floatingAfter - debt`。
 */
function applyRealized(account: IAccount, totalPnL: number, floatingAfter: number): IAccount {
  const rawBalance = +(account.balance + totalPnL).toFixed(2);
  const balance = Math.max(0, rawBalance);
  const shortfall = +Math.max(0, -rawBalance).toFixed(2);
  const debt = +(account.debt + shortfall).toFixed(2);
  return {
    ...account,
    balance,
    realizedPnL: +(account.realizedPnL + totalPnL).toFixed(2),
    floatingPnL: +floatingAfter.toFixed(2),
    debt,
    equity: +(balance + floatingAfter - debt).toFixed(2),
  };
}

function toClosedTrade(position: IPosition, closeTime: string): IClosedTrade {
  return {
    ...position,
    closePrice: position.currentPrice,
    pnl: +position.floatingPnL.toFixed(2),
    closeTime,
  };
}

/** 从持仓生成平仓记录（只依赖持仓本身，可在函数式 setAccount 之前先算一次）。 */
export function buildClosedTrades(
  positions: readonly IPosition[],
  closeTime: string,
): IClosedTrade[] {
  return positions.map((position) => toClosedTrade(position, closeTime));
}

/**
 * 把已生成的平仓记录落到传入的账户状态上。
 * 调用方应放在 `setAccount((prev) => applyClosedTrades(prev, …))` 里，确保基于最新账户落账。
 */
export function applyClosedTrades(
  account: IAccount,
  closed: readonly IClosedTrade[],
  floatingAfter: number,
): IAccount {
  const totalPnL = +closed.reduce((total, trade) => total + trade.pnl, 0).toFixed(2);
  return applyRealized(account, totalPnL, floatingAfter);
}

export function closeOnePosition(
  account: IAccount,
  position: IPosition,
  closeTime: string,
): { account: IAccount; closed: IClosedTrade } {
  const [closed] = buildClosedTrades([position], closeTime);
  return {
    account: applyClosedTrades(account, [closed], account.floatingPnL - closed.pnl),
    closed,
  };
}

export function closeAllPositions(
  account: IAccount,
  positions: readonly IPosition[],
  closeTime: string,
): { account: IAccount; closed: IClosedTrade[] } {
  const closed = buildClosedTrades(positions, closeTime);
  return { account: applyClosedTrades(account, closed, 0), closed };
}