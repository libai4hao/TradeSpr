// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import {
  fetchRealRateHistoryMatrix,
  getRatesData,
  type MarketRatesSnapshot,
  type MarketRateDay,
} from '@/services/market';
import { useExchangeRates } from './useExchangeRates';

vi.mock('@/services/market', () => ({
  getRatesData: vi.fn(),
  fetchRealRateHistoryMatrix: vi.fn(),
}));

const latestRates = {
  usd: 6.68,
  eur: 7.2,
  jpy: 0.0414,
  gbp: 8.6,
  hkd: 0.85,
  cny: 1,
  aud: 4.3,
  cad: 4.85,
};

const historyDays: MarketRateDay[] = [
  { date: '2026-12-14', rates: { ...latestRates, usd: 6.5, eur: 6.8, jpy: 0.0418 } },
  { date: '2026-12-15', rates: latestRates },
];

function realSnapshot(): MarketRatesSnapshot {
  return {
    rates: latestRates,
    date: '2026-12-15',
    source: 'real',
    fetchedAt: new Date('2026-12-15T08:00:00Z'),
  };
}

describe('useExchangeRates', () => {
  beforeEach(() => {
    vi.mocked(getRatesData).mockReset();
    vi.mocked(fetchRealRateHistoryMatrix).mockReset();
  });

  afterEach(() => {
    cleanup();
  });

  it('真实源：按归一化汇率换算，常用货币对各用各自的历史涨跌，透传缺失日期', async () => {
    vi.mocked(getRatesData).mockResolvedValue(realSnapshot());
    vi.mocked(fetchRealRateHistoryMatrix).mockResolvedValue({
      days: historyDays,
      missingDates: ['2026-12-10'],
    });

    const { result } = renderHook(() => useExchangeRates(7, 0));

    await waitFor(() => expect(result.current.customRate.rate).toBeCloseTo(6.68, 4));
    await waitFor(() => expect(result.current.popularRates[1].change).toBeCloseTo(0.4, 4));

    expect(result.current.loading).toBe(false);
    expect(result.current.missingDates).toEqual(['2026-12-10']);
    expect(fetchRealRateHistoryMatrix).toHaveBeenCalledWith(7, expect.anything(), '2026-12-15');
    expect(result.current.historyData).toHaveLength(2);
    expect(result.current.customRate.change).toBeCloseTo(0.18, 4);
    expect(result.current.customRate.changePercent).toBeCloseTo(2.77, 2);
    expect(result.current.customRate.trend).toBe('up');

    const usdCny = result.current.popularRates.find((r) => r.baseCurrency === 'USD' && r.targetCurrency === 'CNY');
    const eurCny = result.current.popularRates.find((r) => r.baseCurrency === 'EUR' && r.targetCurrency === 'CNY');
    expect(usdCny?.rate).toBeCloseTo(6.68, 4);
    expect(usdCny?.change).toBeCloseTo(0.18, 4);
    expect(eurCny?.rate).toBeCloseTo(7.2, 4);
    // 若错用选中对(USD/CNY)的历史，这里会得到 0.18
    expect(eurCny?.change).toBeCloseTo(0.4, 4);
    expect(eurCny?.changePercent).toBeCloseTo(5.88, 2);

    // 小汇率（JPY/CNY ≈ 0.0414）须保留足够精度，不能因 4 位小数舍入把涨跌吃掉
    const jpyCny = result.current.popularRates.find((r) => r.baseCurrency === 'JPY' && r.targetCurrency === 'CNY');
    expect(jpyCny?.rate).toBeCloseTo(0.0414, 6);
    expect(jpyCny?.change).toBeCloseTo(-0.0004, 6);
    expect(jpyCny?.changePercent).toBeCloseTo(-0.96, 2);
  });

  it('交换货币后汇率取倒数（USD/CNY ↔ CNY/USD）', async () => {
    vi.mocked(getRatesData).mockResolvedValue(realSnapshot());
    vi.mocked(fetchRealRateHistoryMatrix).mockResolvedValue({ days: historyDays, missingDates: [] });

    const { result } = renderHook(() => useExchangeRates(7, 0));
    await waitFor(() => expect(result.current.customRate.rate).toBeCloseTo(6.68, 4));

    act(() => result.current.swapCurrencies());

    await waitFor(() => expect(result.current.baseCurrency).toBe('CNY'));
    expect(result.current.targetCurrency).toBe('USD');
    expect(result.current.customRate.rate).toBeCloseTo(1 / 6.68, 4);
  });

  it('降级 mock 时不拉取真实历史，并清空已有逐日快照', async () => {
    vi.mocked(getRatesData)
      .mockResolvedValueOnce(realSnapshot())
      .mockResolvedValueOnce({
        rates: latestRates,
        date: '2026-12-16',
        source: 'mock',
        fetchedAt: new Date('2026-12-16T08:00:00Z'),
      });
    vi.mocked(fetchRealRateHistoryMatrix).mockResolvedValue({
      days: historyDays,
      missingDates: ['2026-12-10'],
    });

    const { result, rerender } = renderHook(({ refreshKey }) => useExchangeRates(7, refreshKey), {
      initialProps: { refreshKey: 0 },
    });
    await waitFor(() => expect(result.current.historyData).toHaveLength(2));
    expect(fetchRealRateHistoryMatrix).toHaveBeenCalledTimes(1);

    rerender({ refreshKey: 1 });

    await waitFor(() => expect(result.current.snapshot?.source).toBe('mock'));
    expect(fetchRealRateHistoryMatrix).toHaveBeenCalledTimes(1);
    expect(result.current.customRate.rate).toBeCloseTo(6.68, 4);
    // 降级 mock 后仍应展示模拟涨跌（不再静默归零），并清空缺失日期
    expect(result.current.missingDates).toEqual([]);
    expect(result.current.customRate.change).not.toBe(0);
    expect(result.current.customRate.trend).not.toBe('flat');
    expect(result.current.historyData).toHaveLength(7);
    const usdCny = result.current.popularRates[0];
    expect(usdCny.change).not.toBe(0);
    expect(usdCny.trend).not.toBe('flat');
  });
});