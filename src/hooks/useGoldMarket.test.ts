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

  it('同一数据日期手动刷新：只更新现价，沿用已加载历史，不重复拉取也不闪烁回加载态', async () => {
    vi.mocked(getGoldData)
      .mockResolvedValueOnce(realSnapshot())
      .mockResolvedValueOnce({ ...realSnapshot(), prices: makePrices(3400, 0) });
    vi.mocked(fetchRealGoldHistory).mockResolvedValue({
      points: [
        { date: '2026-11-16', price: 3000 },
        { date: '2026-12-15', price: 3300 },
      ],
      missingDates: [],
    });

    const { result, rerender } = renderHook(({ k }) => useGoldMarket(k), {
      initialProps: { k: 0 },
    });
    await waitFor(() => expect(result.current.historyStatus).toBe('ready'));
    expect(fetchRealGoldHistory).toHaveBeenCalledTimes(1);

    rerender({ k: 1 });

    await waitFor(() => expect(result.current.goldPrices[0].price).toBe(3400));
    expect(fetchRealGoldHistory).toHaveBeenCalledTimes(1);
    expect(result.current.historyStatus).toBe('ready');
    expect(result.current.goldPrices[0].changePercent).toBe(10);
  });

  it('真实源历史拉取中：historyStatus=loading，涨跌为 0 占位（不得当作真实涨跌展示），就绪后才转为 ready', async () => {
    vi.mocked(getGoldData).mockResolvedValue(realSnapshot());
    let resolveHistory!: (value: { points: Array<{ date: string; price: number }>; missingDates: string[] }) => void;
    vi.mocked(fetchRealGoldHistory).mockReturnValue(new Promise((resolve) => {
      resolveHistory = resolve;
    }));

    const { result } = renderHook(() => useGoldMarket(0));

    await waitFor(() => expect(result.current.snapshot?.source).toBe('real'));
    expect(result.current.loading).toBe(false);
    expect(result.current.historyStatus).toBe('loading');
    expect(result.current.spotHistory).toEqual([]);
    expect(result.current.goldPrices[0].changePercent).toBe(0);

    resolveHistory({
      points: [
        { date: '2026-11-16', price: 3000 },
        { date: '2026-12-15', price: 3300 },
      ],
      missingDates: [],
    });

    await waitFor(() => expect(result.current.historyStatus).toBe('ready'));
    expect(result.current.goldPrices[0].changePercent).toBe(10);
  });

  it('真实源历史拉取失败：historyStatus=error，清空历史且不残留 0.00% 的已就绪假象', async () => {
    vi.mocked(getGoldData).mockResolvedValue(realSnapshot());
    vi.mocked(fetchRealGoldHistory).mockRejectedValue(new Error('network down'));
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    const { result } = renderHook(() => useGoldMarket(0));

    await waitFor(() => expect(result.current.historyStatus).toBe('error'));
    expect(result.current.spotHistory).toEqual([]);
    expect(result.current.missingDates).toEqual([]);
    expect(result.current.goldPrices[0].changePercent).toBe(0);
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