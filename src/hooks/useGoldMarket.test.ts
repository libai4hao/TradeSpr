// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, renderHook, waitFor } from '@testing-library/react';
import {
  fetchRealGoldHistory,
  getGoldData,
  type MarketGoldSnapshot,
} from '@/services/market';
import type { IGoldPrice } from '@/data/gold';
import { useGoldMarket } from './useGoldMarket';

vi.mock('@/services/market', () => ({
  getGoldData: vi.fn(),
  fetchRealGoldHistory: vi.fn(),
}));

const NAMES = ['国际现货黄金', '人民币计价金价', '黄金T+D', '纸黄金'];

function makePrices(price: number, changePercent: number): IGoldPrice[] {
  return NAMES.map((name, i) => ({
    id: `gold-${i}`,
    name,
    unit: i === 0 ? '美元/盎司' : '元/克',
    price: price - i * 0.1,
    change: +(((price - i * 0.1) * changePercent) / 100).toFixed(2),
    changePercent,
    high: Number.NaN,
    low: Number.NaN,
    open: Number.NaN,
    updateTime: '2026-12-15',
  }));
}

function realSnapshot(): MarketGoldSnapshot {
  return {
    prices: makePrices(3300, 0),
    date: '2026-12-15',
    source: 'real',
    fetchedAt: new Date('2026-12-15T08:00:00Z'),
  };
}

function mockSnapshot(): MarketGoldSnapshot {
  return {
    prices: makePrices(2000, 5),
    date: '2026-12-16',
    source: 'mock',
    fetchedAt: new Date('2026-12-16T08:00:00Z'),
  };
}

describe('useGoldMarket', () => {
  beforeEach(() => {
    vi.mocked(getGoldData).mockReset();
    vi.mocked(fetchRealGoldHistory).mockReset();
  });

  afterEach(() => {
    cleanup();
  });

  it('真实源：按 30 天现货历史首尾计算涨跌百分比并同比例换算各品类，透传缺失日期', async () => {
    vi.mocked(getGoldData).mockResolvedValue(realSnapshot());
    vi.mocked(fetchRealGoldHistory).mockResolvedValue({
      points: [
        { date: '2026-11-16', price: 3000 },
        { date: '2026-12-15', price: 3300 },
      ],
      missingDates: ['2026-12-03'],
    });

    const { result } = renderHook(() => useGoldMarket(0));

    await waitFor(() => expect(result.current.goldPrices[0].changePercent).toBe(10));

    expect(result.current.loading).toBe(false);
    expect(result.current.spotHistory).toHaveLength(2);
    expect(result.current.missingDates).toEqual(['2026-12-03']);
    expect(result.current.goldPrices[0].change).toBeCloseTo(300, 2);
    expect(result.current.goldPrices[1].changePercent).toBe(10);
    expect(result.current.goldPrices[1].change).toBeCloseTo(+((3300 - 0.1) * (300 / 3300)).toFixed(2), 2);
    expect(vi.mocked(fetchRealGoldHistory)).toHaveBeenCalledWith(30, expect.anything(), '2026-12-15');
    expect(vi.mocked(getGoldData)).toHaveBeenCalledWith(expect.anything(), 0);
  });

  it('降级 mock：保留 mock 自带涨跌，清空此前真实历史与缺失日期且不再拉取历史', async () => {
    vi.mocked(getGoldData)
      .mockResolvedValueOnce(realSnapshot())
      .mockResolvedValueOnce(mockSnapshot());
    vi.mocked(fetchRealGoldHistory).mockResolvedValue({
      points: [
        { date: '2026-11-16', price: 3000 },
        { date: '2026-12-15', price: 3300 },
      ],
      missingDates: ['2026-12-03'],
    });

    const { result, rerender } = renderHook(({ refreshKey }) => useGoldMarket(refreshKey), {
      initialProps: { refreshKey: 0 },
    });
    await waitFor(() => expect(result.current.goldPrices[0].changePercent).toBe(10));
    expect(result.current.spotHistory).toHaveLength(2);

    rerender({ refreshKey: 1 });

    await waitFor(() => expect(result.current.snapshot?.source).toBe('mock'));
    expect(fetchRealGoldHistory).toHaveBeenCalledTimes(1);
    expect(result.current.spotHistory).toEqual([]);
    expect(result.current.missingDates).toEqual([]);
    expect(result.current.goldPrices[0].changePercent).toBe(5);
    expect(result.current.goldPrices[0].change).toBeCloseTo(100, 2);
  });
});