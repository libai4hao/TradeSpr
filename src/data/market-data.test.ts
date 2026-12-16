import { describe, expect, it } from 'vitest';
import { generateMockExchangeRate, generateMockRateHistory, roundRate } from './exchange';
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

  it('mock 汇率涨跌与真实源同口径：取近 7 天模拟历史首尾，基准汇率对齐真实量级', () => {
    const rate = generateMockExchangeRate('USD', 'CNY', 2);
    const history = generateMockRateHistory('USD', 'CNY', 7, 2, rate.rate);
    const first = history[0].rate;

    expect(rate.change).toBeCloseTo(roundRate(rate.rate - first), 6);
    expect(rate.changePercent).toBeCloseTo(+(((rate.rate - first) / first) * 100).toFixed(2), 2);
    expect(rate.rate).toBeGreaterThan(6);
    expect(rate.rate).toBeLessThan(7.5);
  });
});

describe('gold mock data', () => {
  it('anchors the latest history point to the current price', () => {
    const current = generateMockGoldPrices(4)[0];
    const history = generateMockGoldHistory(0, 30, 4, current.price);

    expect(history.at(-1)?.price).toBe(current.price);
  });

  it('mock 金价涨跌与真实源同口径：取近 30 天模拟历史首尾，基准价对齐真实量级', () => {
    const price = generateMockGoldPrices(3)[0];
    const history = generateMockGoldHistory(0, 30, 3, price.price);
    const first = history[0].price;

    expect(price.change).toBeCloseTo(+(price.price - first).toFixed(2), 2);
    expect(price.changePercent).toBeCloseTo(+(((price.price - first) / first) * 100).toFixed(2), 2);
    expect(price.price).toBeGreaterThan(3500);
    expect(price.price).toBeLessThan(3900);
  });
});
