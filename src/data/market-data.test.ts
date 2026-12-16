import { describe, expect, it } from 'vitest';
import { generateMockExchangeRate, generateMockRateHistory } from './exchange';
import { generateMockGoldHistory, generateMockGoldPrices } from './gold';

describe('exchange mock data', () => {
  it('keeps identical currencies at parity', () => {
    const rate = generateMockExchangeRate('USD', 'USD', 3);

    expect(rate.rate).toBe(1);
    expect(rate.change).toBe(0);
    expect(rate.changePercent).toBe(0);
    expect(rate.trend).toBe('flat');
  });

  it('anchors the latest history point to the current quote', () => {
    const current = generateMockExchangeRate('USD', 'CNY', 2);
    const history = generateMockRateHistory('USD', 'CNY', 7, 2, current.rate);

    expect(history.at(-1)?.rate).toBe(current.rate);
  });

  it('changePercent 与 trend 符号一致（下跌不为正）', () => {
    let seenDown = false;
    for (let refreshKey = 0; refreshKey < 50; refreshKey++) {
      const rate = generateMockExchangeRate('USD', 'CNY', refreshKey);
      if (rate.trend === 'down') {
        seenDown = true;
        expect(rate.change).toBeLessThan(0);
        expect(rate.changePercent).toBeLessThan(0);
      }
      if (rate.trend === 'up') {
        expect(rate.change).toBeGreaterThan(0);
        expect(rate.changePercent).toBeGreaterThan(0);
      }
    }
    expect(seenDown).toBe(true);
  });
});

describe('gold mock data', () => {
  it('anchors the latest history point to the current price', () => {
    const current = generateMockGoldPrices(4)[0];
    const history = generateMockGoldHistory(0, 30, 4, current.price);

    expect(history.at(-1)?.price).toBe(current.price);
  });
});
