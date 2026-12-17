// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getRatesData } from '@/services/market';
import { useFxRealRates } from './useFxRealRates';

vi.mock('@/services/market', () => ({ getRatesData: vi.fn() }));

const mockedGetRatesData = vi.mocked(getRatesData);

function realSnapshot() {
  return {
    rates: {
      usd: 7,
      eur: 7.8,
      jpy: 0.045,
      gbp: 9,
      hkd: 0.9,
      cny: 1,
      aud: 4.5,
      cad: 5,
    },
    date: '2026-12-16',
    source: 'real',
    fetchedAt: new Date('2026-12-16T10:00:00Z'),
  };
}

describe('useFxRealRates', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    mockedGetRatesData.mockReset();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('失败后 5s 重试并成功设置锚点', async () => {
    mockedGetRatesData
      .mockRejectedValueOnce(new Error('network'))
      .mockResolvedValueOnce(realSnapshot() as never);

    const { result } = renderHook(() => useFxRealRates(true));
    await act(async () => {
      await Promise.resolve();
    });
    expect(result.current).toBeNull();

    await act(async () => {
      vi.advanceTimersByTime(5000);
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(result.current?.date).toBe('2026-12-16');
    expect(mockedGetRatesData).toHaveBeenCalledTimes(2);
  });

  it('连续失败最多重试 3 次后停止', async () => {
    mockedGetRatesData.mockRejectedValue(new Error('network'));

    const { result } = renderHook(() => useFxRealRates(true));
    await act(async () => {
      await Promise.resolve();
    });

    for (let i = 0; i < 3; i++) {
      await act(async () => {
        vi.advanceTimersByTime(5000);
        await Promise.resolve();
        await Promise.resolve();
      });
    }

    expect(result.current).toBeNull();
    expect(mockedGetRatesData).toHaveBeenCalledTimes(4);
  });
});
