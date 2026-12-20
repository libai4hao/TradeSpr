import { describe, expect, it } from 'vitest';
import { getInitialAccount, type IAccount, type IPosition } from '@/data/forex-trading';
import {
  applyClosedTrades,
  buildClosedTrades,
  closeAllPositions,
  closeOnePosition,
} from './close-position';

const accountWith = (floatingPnL: number): IAccount => ({
  ...getInitialAccount(10000),
  balance: 1000,
  equity: 1000 + floatingPnL,
  floatingPnL,
});

const pos = (id: string, floatingPnL: number): IPosition => ({
  id,
  pair: {
    symbol: 'EUR/USD',
    base: 'EUR',
    quote: 'USD',
    name: 'EUR/USD',
    basePrice: 1,
    pip: 0.0001,
  },
  direction: 'buy',
  amount: 100,
  openPrice: 1,
  currentPrice: 1,
  openTime: '2026/01/01 10:00',
  floatingPnL,
});

describe('close-position', () => {
  it('单笔平仓把盈亏计入余额与已实现', () => {
    const r = closeOnePosition(accountWith(50), pos('p1', 50), '2026/01/02 10:00');
    expect(r.account.balance).toBe(1050);
    expect(r.account.realizedPnL).toBe(50);
    expect(r.account.floatingPnL).toBe(0);
    expect(r.account.equity).toBe(1050);
    expect(r.closed.pnl).toBe(50);
    expect(r.closed.closeTime).toBe('2026/01/02 10:00');
  });

  it('单笔巨亏时余额夹 0、shortfall 进 debt', () => {
    const r = closeOnePosition(accountWith(-1500), pos('p1', -1500), '2026/01/02 10:00');
    expect(r.account.balance).toBe(0);
    expect(r.account.debt).toBe(500);
    expect(r.account.equity).toBe(-500);
  });

  it('全平把多笔盈亏汇总一次结算', () => {
    const r = closeAllPositions(
      accountWith(20),
      [pos('p1', 30), pos('p2', -10)],
      '2026/01/02 10:00',
    );
    expect(r.account.balance).toBe(1020);
    expect(r.account.realizedPnL).toBe(20);
    expect(r.account.floatingPnL).toBe(0);
    expect(r.account.equity).toBe(1020);
    expect(r.closed.map((t) => t.pnl)).toEqual([30, -10]);
  });

  it('全平亏损超过余额时同样夹 0 并记债', () => {
    const r = closeAllPositions(accountWith(-1200), [pos('p1', -1200)], '2026/01/02 10:00');
    expect(r.account.balance).toBe(0);
    expect(r.account.debt).toBe(200);
  });

  it('applyClosedTrades 基于最新账户落账：不覆盖较新的余额与已实现盈亏', () => {
    const stale = accountWith(50);
    const latest = { ...accountWith(50), balance: 1200, realizedPnL: 200, equity: 1250 };
    const closed = buildClosedTrades([pos('p1', 50)], '2026/01/02 10:00');
    const next = applyClosedTrades(latest, closed, latest.floatingPnL - closed[0].pnl);
    expect(next.balance).toBe(1250);
    expect(next.realizedPnL).toBe(250);
    expect(next.floatingPnL).toBe(0);
    expect(next.equity).toBe(1250);
    expect(stale.balance).toBe(1000);
  });
});
