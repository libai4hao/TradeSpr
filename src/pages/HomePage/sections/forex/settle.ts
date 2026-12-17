import {
  accruedLoanInterest,
  calculateFloatingPnL,
  getPriceAtTime,
  type IAccount,
  type IClosedTrade,
  type IForexPair,
  type ILoan,
  type IPosition,
  type ITimeline,
} from '@/data/forex-trading';
import { formatDateTime } from './format';

/** 统一取价函数：实时报价、结算、爆仓必须共用同一实现 */
export type PriceResolver = (pair: IForexPair, time: Date, timeline: ITimeline) => number;

export interface SettleResult {
  account: IAccount;
  history: IClosedTrade[];
  interestPaid: number;
  debtAtEnd: number;
}

/**
 * 结算当前所有持仓并更新账户余额/已实现盈亏/净值。
 *
 * - `resolvePrice` 必须与实时报价共用（真实汇率锚定/模拟基准一致）；
 * - `loans` 用于结算时自动扣除本金 + 按模拟时间累计的利息；
 * - 余额不足时 `balance` 归零、`debt` 记录 shortfall，避免 balance 为负时重复计债。
 */
export function settleAccountAtTime(
  account: IAccount,
  openPositions: IPosition[],
  history: IClosedTrade[],
  simTime: Date,
  timeline: ITimeline,
  resolvePrice: PriceResolver = (pair, time, tl) => getPriceAtTime(pair, time, tl),
  loans: readonly ILoan[] = [],
): SettleResult {
  const closeTime = formatDateTime(simTime);
  const closedTrades: IClosedTrade[] = openPositions.map((position) => {
    const closePrice = resolvePrice(position.pair, simTime, timeline);
    const pnl = +calculateFloatingPnL(
      position.direction,
      position.amount,
      position.openPrice,
      closePrice,
      position.pair,
    ).toFixed(2);

    return {
      id: position.id,
      pair: position.pair,
      direction: position.direction,
      amount: position.amount,
      openPrice: position.openPrice,
      closePrice,
      pnl,
      openTime: position.openTime,
      closeTime,
    };
  });
  const settlementPnL = closedTrades.reduce((total, trade) => total + trade.pnl, 0);
  let balance = +(account.balance + settlementPnL).toFixed(2);

  const interestPaid = +loans
    .reduce((total, loan) => total + accruedLoanInterest(loan, simTime.getTime()), 0)
    .toFixed(2);
  const loanPrincipal = loans.reduce((total, loan) => total + loan.principal, 0);
  const principal = account.debt > 0 ? account.debt : loanPrincipal;
  const repay = +(principal + interestPaid).toFixed(2);
  const shortfall = +Math.max(0, repay - balance).toFixed(2);
  balance = +Math.max(0, balance - repay).toFixed(2);

  const settledAccount: IAccount = {
    ...account,
    balance,
    realizedPnL: +(account.realizedPnL + settlementPnL - interestPaid).toFixed(2),
    floatingPnL: 0,
    debt: shortfall,
    equity: +(balance - shortfall).toFixed(2),
  };

  return {
    account: settledAccount,
    history: [...closedTrades, ...history],
    interestPaid,
    debtAtEnd: shortfall,
  };
}
