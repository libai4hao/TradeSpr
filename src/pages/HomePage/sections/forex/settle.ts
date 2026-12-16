import {
  calculateFloatingPnL,
  getPriceAtTime,
  type IAccount,
  type IClosedTrade,
  type IPosition,
  type ITimeline,
} from '@/data/forex-trading';
import { formatDateTime } from './format';

/** 结算当前所有持仓并更新账户余额/已实现盈亏/净值 */
export function settleAccountAtTime(
  account: IAccount,
  openPositions: IPosition[],
  history: IClosedTrade[],
  simTime: Date,
  timeline: ITimeline,
): { account: IAccount; history: IClosedTrade[] } {
  const closeTime = formatDateTime(simTime);
  const closedTrades: IClosedTrade[] = openPositions.map((position) => {
    const closePrice = getPriceAtTime(position.pair, simTime, timeline);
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
  const balance = +(account.balance + settlementPnL).toFixed(2);
  const settledAccount: IAccount = {
    ...account,
    balance,
    realizedPnL: +(account.realizedPnL + settlementPnL).toFixed(2),
    floatingPnL: 0,
    equity: +(balance - account.debt).toFixed(2),
  };

  return {
    account: settledAccount,
    history: [...closedTrades, ...history],
  };
}