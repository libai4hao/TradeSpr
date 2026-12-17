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
      balance: 9505,
      equity: 9505,
      realizedPnL: 5,
      floatingPnL: 0,
      debt: 0,
    });
  });

  it('结算使用注入的统一取价函数（真实汇率锚定）', () => {
    const account = getInitialAccount(10000);
    const position = makePosition('p', { openPrice: 1.0, amount: 1000 });
    const result = settleAccountAtTime(account, [position], [], simTime, timeline, () => 1.2);
    expect(result.history[0].closePrice).toBe(1.2);
    expect(result.history[0].pnl).toBe(200);
  });

  it('结算自动归还本金 + 按模拟时间累计的利息', () => {
    const borrowed = new Date(simTime.getTime() - 365 * 86400000);
    const loan = {
      id: 'loan-1',
      principal: 1000,
      rate: 0.08,
      totalRepay: 1080,
      borrowedTime: borrowed.toISOString(),
    };
    const account = {
      ...getInitialAccount(10000),
      balance: 11000,
      equity: 10000,
      debt: 1000,
    };
    const result = settleAccountAtTime(account, [], [], simTime, timeline, undefined, [loan]);
    expect(result.interestPaid).toBeCloseTo(80, 2);
    expect(result.account.balance).toBeCloseTo(9920, 2);
    expect(result.account.debt).toBe(0);
    expect(result.account.equity).toBeCloseTo(9920, 2);
  });

  it('余额不足时 balance 归零、debt 记录 shortfall，不重复计债', () => {
    const account = { ...getInitialAccount(10000), balance: 0, equity: -100, debt: 100 };
    const result = settleAccountAtTime(account, [], [], simTime, timeline);
    expect(result.account.balance).toBe(0);
    expect(result.account.debt).toBe(100);
    expect(result.account.equity).toBe(-100);
  });

  it('无持仓时清空浮动盈亏并归还剩余贷款本金', () => {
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
      balance: 5175,
      equity: 5175,
      realizedPnL: 200,
      floatingPnL: 0,
      debt: 0,
    });
  });
});