import { describe, expect, it } from 'vitest';
import {
  FOREX_PAIRS,
  TIMELINES,
  getPriceAtTime,
  getInitialAccount,
  type IClosedTrade,
  type IPosition,
} from '@/data/forex-trading';
import { settleAccountAtTime } from './settle';

const eurusd = FOREX_PAIRS[0];
const timeline = TIMELINES[0];
const simTime = new Date(2026, 0, 15, 10, 30);

function makePosition(id: string, overrides: Partial<IPosition>): IPosition {
  const closePrice = getPriceAtTime(eurusd, simTime, timeline);
  return {
    id,
    pair: eurusd,
    direction: 'buy',
    amount: 1000,
    openPrice: closePrice - 0.01,
    currentPrice: closePrice,
    openTime: '2026/01/14 10:30',
    floatingPnL: 10,
    ...overrides,
  };
}

describe('settleAccountAtTime', () => {
  it('按当前价平掉全部持仓并更新余额、已实现盈亏与净值', () => {
    const closePrice = getPriceAtTime(eurusd, simTime, timeline);
    const history: IClosedTrade[] = [
      {
        id: 'old-trade',
        pair: eurusd,
        direction: 'buy',
        amount: 100,
        openPrice: closePrice,
        closePrice,
        pnl: 0,
        openTime: '2026/01/10 09:00',
        closeTime: '2026/01/10 10:00',
      },
    ];
    const account = {
      ...getInitialAccount(10000),
      balance: 9990,
      equity: 10000,
      debt: 500,
      realizedPnL: -10,
      floatingPnL: 10,
    };

    const result = settleAccountAtTime(
      account,
      [
        makePosition('buy-1', { direction: 'buy', openPrice: closePrice - 0.01 }),
        makePosition('sell-1', { direction: 'sell', amount: 500, openPrice: closePrice + 0.01 }),
      ],
      history,
      simTime,
      timeline,
    );

    expect(result.history.map((trade) => trade.id)).toEqual(['buy-1', 'sell-1', 'old-trade']);
    expect(result.history[0]).toMatchObject({
      closePrice,
      pnl: 10,
      closeTime: '2026/01/15 10:30',
    });
    expect(result.history[1]).toMatchObject({
      closePrice,
      pnl: 5,
      closeTime: '2026/01/15 10:30',
    });
    expect(result.account).toMatchObject({
      balance: 10005,
      equity: 9505,
      realizedPnL: 5,
      floatingPnL: 0,
      debt: 500,
    });
  });

  it('无持仓时仅清空浮动盈亏并保持余额不变', () => {
    const account = {
      ...getInitialAccount(5000),
      balance: 5200,
      equity: 5175,
      debt: 25,
      realizedPnL: 200,
      floatingPnL: -10,
    };
    const result = settleAccountAtTime(account, [], [], simTime, timeline);
    expect(result.history).toEqual([]);
    expect(result.account).toMatchObject({
      balance: 5200,
      equity: 5175,
      realizedPnL: 200,
      floatingPnL: 0,
    });
  });
});