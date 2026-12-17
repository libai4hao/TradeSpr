import { describe, expect, it } from 'vitest';
import {
  FOREX_PAIRS,
  TIMELINES,
  calculateFloatingPnL,
  calculatePositionNotionalUsd,
  generatePriceSeriesTimeline,
  generateReport,
  getInitialAccount,
  getPriceAtTime,
  getPriceAtTimeAnchored,
  getRealRateForPair,
  maxDrawdownFromCurve,
  type IClosedTrade,
  type IForexPair,
} from './forex-trading';

const eurUsd = FOREX_PAIRS.find((pair) => pair.symbol === 'EUR/USD')!;
const usdJpy = FOREX_PAIRS.find((pair) => pair.symbol === 'USD/JPY')!;

function createClosedTrade(
  id: string,
  pnl: number,
  closeTime: string,
): IClosedTrade {
  return {
    id,
    pair: eurUsd,
    direction: 'buy',
    amount: 100,
    openPrice: 1.08,
    closePrice: 1.08 + pnl / 100,
    pnl,
    openTime: '2024-01-01T00:00:00Z',
    closeTime,
  };
}

describe('calculateFloatingPnL', () => {
  it('uses the correct sign for USD-base pairs', () => {
    expect(calculateFloatingPnL('buy', 100, 150, 160, usdJpy)).toBeCloseTo(6.25, 10);
    expect(calculateFloatingPnL('sell', 100, 150, 160, usdJpy)).toBeCloseTo(-6.25, 10);
  });

  it('keeps USD-quoted pair PnL in dollars', () => {
    expect(calculateFloatingPnL('buy', 100, 1.08, 1.09, eurUsd)).toBeCloseTo(1, 10);
    expect(calculateFloatingPnL('sell', 100, 1.08, 1.09, eurUsd)).toBeCloseTo(-1, 10);
  });
});

describe('calculatePositionNotionalUsd', () => {
  it('multiplies amount by price for USD-quoted pairs', () => {
    expect(calculatePositionNotionalUsd(100, 1.0856, eurUsd)).toBeCloseTo(108.56, 10);
  });

  it('uses the USD base amount directly for USD-base pairs', () => {
    expect(calculatePositionNotionalUsd(100, 160, usdJpy)).toBe(100);
  });

  it('rejects unsupported cross pairs explicitly', () => {
    const crossPair: IForexPair = {
      ...eurUsd,
      symbol: 'EUR/JPY',
      quote: 'JPY',
    };
    expect(() => calculatePositionNotionalUsd(100, 160, crossPair)).toThrow(/暂不支持/);
  });
});

describe('getPriceAtTime', () => {
  it('produces a continuous series across four-hour steps', () => {
    const timeline = { ...TIMELINES[0], id: 'continuity-test' };
    const start = new Date('2024-06-01T00:00:00Z');
    const fourHours = 4 * 3600 * 1000;
    const prices = Array.from({ length: 49 }, (_, index) =>
      getPriceAtTime(usdJpy, new Date(start.getTime() + index * fourHours), timeline),
    );

    expect(new Set(prices).size).toBeGreaterThan(1);
    for (let index = 1; index < prices.length; index++) {
      expect(prices[index]).toBeGreaterThan(0);
      expect(Math.abs(prices[index] / prices[index - 1] - 1)).toBeLessThan(0.01);
    }
  });

  it('keeps prices stable when the cache extends to earlier times', () => {
    const timeline = { ...TIMELINES[0], id: 'query-order-test' };
    const end = new Date('2024-06-30T00:00:00Z');
    const earlier = new Date('2024-06-01T00:00:00Z');
    const initialEndPrice = getPriceAtTime(usdJpy, end, timeline);

    getPriceAtTime(usdJpy, earlier, timeline);

    expect(getPriceAtTime(usdJpy, end, timeline)).toBe(initialEndPrice);
  });

  it('keeps crisis prices stable when the cache extends to earlier times', () => {
    const timeline = { ...TIMELINES.find((item) => item.id === 'fx-warrior')!, id: 'crisis-cache-test' };
    const end = new Date('2008-06-30T00:00:00Z');
    const earlier = new Date('2008-01-01T00:00:00Z');
    const initialEndPrice = getPriceAtTime(usdJpy, end, timeline);

    getPriceAtTime(usdJpy, earlier, timeline);

    expect(getPriceAtTime(usdJpy, end, timeline)).toBe(initialEndPrice);
  });

  it('does not jump at a yearly base-price boundary', () => {
    const timeline = { ...TIMELINES[0], id: 'year-boundary-test' };
    const before = getPriceAtTime(usdJpy, new Date('2023-12-31T23:59:00Z'), timeline);
    const after = getPriceAtTime(usdJpy, new Date('2024-01-01T00:01:00Z'), timeline);

    expect(Math.abs(after / before - 1)).toBeLessThan(0.001);
  });

  it('reuses cached prices in generated timeline series', () => {
    const timeline = { ...TIMELINES[0], id: 'series-cache-test' };
    const simTime = new Date('2024-06-30T12:00:00Z');
    const first = generatePriceSeriesTimeline(usdJpy, 30, simTime, timeline);
    const second = generatePriceSeriesTimeline(usdJpy, 30, simTime, timeline);

    expect(second).toEqual(first);
    expect(first).toHaveLength(30);
    for (let index = 0; index < first.length; index++) {
      const date = new Date(simTime.getTime() - (29 - index) * 86400000);
      expect(first[index].value).toBe(getPriceAtTime(usdJpy, date, timeline));
    }
  });
});

describe('generateReport', () => {
  it('calculates max drawdown in close-time order without mutating the input', () => {
    const trades = [
      createClosedTrade('third', 100, '2024-01-03T10:00:00Z'),
      createClosedTrade('second', -300, '2024-01-02T10:00:00Z'),
      createClosedTrade('first', 200, '2024-01-01T10:00:00Z'),
    ];
    const originalOrder = trades.map((trade) => trade.id);
    const account = { ...getInitialAccount(1000), balance: 1000, equity: 1000 };
    const report = generateReport(
      account,
      trades,
      new Date('2024-01-01T00:00:00Z'),
      new Date('2024-01-03T11:00:00Z'),
      new Date('2024-01-01T00:00:00Z'),
      new Date('2024-01-03T10:00:00Z'),
      TIMELINES[0],
      'manual',
    );

    expect(report.maxDrawdown).toBeCloseTo(25, 10);
    expect(report.totalPnL).toBe(0);
    expect(trades.map((trade) => trade.id)).toEqual(originalOrder);
  });

  it('does not treat borrowed principal as profit', () => {
    const account = {
      ...getInitialAccount(1000),
      balance: 1500,
      debt: 500,
      equity: 1000,
    };
    const report = generateReport(
      account,
      [],
      new Date('2024-01-01T00:00:00Z'),
      new Date('2024-01-01T01:00:00Z'),
      new Date('2024-01-01T00:00:00Z'),
      new Date('2024-01-01T01:00:00Z'),
      TIMELINES[0],
      'manual',
    );

    expect(report.finalBalance).toBe(1500);
    expect(report.finalEquity).toBe(1000);
    expect(report.totalPnL).toBe(0);
    expect(account.realizedPnL).toBe(0);
  });

  it('includes loan-interest repayments in drawdown chronology', () => {
    const trades = [
      createClosedTrade('first', 200, '2024-01-01T10:00:00Z'),
      createClosedTrade('second', 200, '2024-01-01T12:00:00Z'),
    ];
    const account = {
      ...getInitialAccount(1000),
      balance: 1350,
      equity: 1350,
      realizedPnL: 400,
    };
    const report = generateReport(
      account,
      trades,
      new Date('2024-01-01T00:00:00Z'),
      new Date('2024-01-01T13:00:00Z'),
      new Date('2024-01-01T00:00:00Z'),
      new Date('2024-01-01T12:00:00Z'),
      TIMELINES[0],
      'manual',
      [{ time: '2024-01-01T11:00:00Z', amount: -50 }],
    );

    expect(report.maxDrawdown).toBeCloseTo((50 / 1200) * 100, 10);
    expect(report.totalPnL).toBe(350);
  });

  it('counts break-even trades as neither winning nor losing trades', () => {
    const trades = [
      createClosedTrade('win', 100, '2024-01-01T10:00:00Z'),
      createClosedTrade('flat', 0, '2024-01-01T11:00:00Z'),
      createClosedTrade('loss', -50, '2024-01-01T12:00:00Z'),
    ];
    const account = { ...getInitialAccount(1000), balance: 1050, equity: 1050 };
    const report = generateReport(
      account,
      trades,
      new Date('2024-01-01T00:00:00Z'),
      new Date('2024-01-01T13:00:00Z'),
      new Date('2024-01-01T00:00:00Z'),
      new Date('2024-01-01T12:00:00Z'),
      TIMELINES[0],
      'manual',
    );

    expect(report.totalTrades).toBe(3);
    expect(report.winningTrades).toBe(1);
    expect(report.losingTrades).toBe(1);
    expect(report.winRate).toBeCloseTo(100 / 3, 10);
  });
});

describe('getInitialAccount', () => {
  it('starts with no debt', () => {
    const account = getInitialAccount(5000);

    expect(account.debt).toBe(0);
    expect(account.balance).toBe(5000);
    expect(account.equity).toBe(5000);
  });
});

describe('真实汇率锚点', () => {
  const rates = {
    usd: 6.7008,
    eur: 7.215,
    jpy: 0.041419,
    gbp: 8.6082,
    hkd: 0.8553,
    cny: 1,
    aud: 4.3148,
    cad: 4.6484,
  };

  it('由「1 单位货币兑 CNY」汇率表换算货币对交叉汇率', () => {
    expect(getRealRateForPair(eurUsd, rates)).toBeCloseTo(7.215 / 6.7008, 8);
    expect(getRealRateForPair(usdJpy, rates)).toBeCloseTo(6.7008 / 0.041419, 6);
    expect(getRealRateForPair(eurUsd, { usd: 6.7 })).toBeNull();
    expect(getRealRateForPair(eurUsd, null)).toBeNull();
  });

  it('current 时间线以真实汇率为锚：现时价格贴近真实交叉汇率', () => {
    const current = TIMELINES.find((t) => t.id === 'current')!;
    const realRate = 1.0767;
    const now = new Date();
    const anchored = getPriceAtTimeAnchored(eurUsd, now, current, realRate);
    const unanchored = getPriceAtTime(eurUsd, now, current);

    // 锚定后应显著更接近真实汇率（随机游走偏移只保留相对比例，不会停在 1.0856 常量上）
    expect(Math.abs(anchored - realRate)).toBeLessThan(0.05);
    expect(Math.abs(anchored - realRate)).toBeLessThan(Math.abs(unanchored - realRate) + 0.05);
  });

  it('历史时间线不锚定真实汇率，保持模拟基准', () => {
    const historical = TIMELINES.find((t) => t.id === 'fx-warrior')!;
    const t = new Date('2008-06-01T00:00:00Z');

    expect(getPriceAtTimeAnchored(eurUsd, t, historical, 1.0767)).toBe(
      getPriceAtTime(eurUsd, t, historical),
    );
  });

  it('maxDrawdownFromCurve 按权益曲线峰值回撤计算', () => {
    expect(
      maxDrawdownFromCurve([
        { t: 0, equity: 10000 },
        { t: 1, equity: 5000 },
        { t: 2, equity: 10000 },
      ]),
    ).toBeCloseTo(50, 6);
  });

  it('generateReport 使用权益曲线计算最大回撤', () => {
    const account = getInitialAccount(10000);
    const report = generateReport(
      account,
      [],
      new Date(),
      new Date(),
      new Date(),
      new Date(),
      TIMELINES[0],
      'manual',
      [],
      [
        { t: 0, equity: 10000 },
        { t: 1, equity: 5000 },
        { t: 2, equity: 10000 },
      ],
    );
    expect(report.maxDrawdown).toBeCloseTo(50, 6);
  });

  it('generatePriceSeriesTimeline 透传真实汇率锚点', () => {
    const current = TIMELINES.find((t) => t.id === 'current')!;
    const simTime = new Date();
    const series = generatePriceSeriesTimeline(eurUsd, 5, simTime, current, 1.0767);

    expect(series.at(-1)?.value).toBe(
      getPriceAtTimeAnchored(eurUsd, simTime, current, 1.0767),
    );
  });
});
