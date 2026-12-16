import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getMarketConfig } from '@/config/market';
import {
  clearMarketCache,
  fetchRealGoldHistory,
  fetchRealGoldSnapshot,
  fetchRealRateHistory,
  fetchRealRateHistoryMatrix,
  fetchRealRatesSnapshot,
  getGoldData,
  getRatesData,
} from './market';

vi.mock('@/config/market', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/config/market')>();
  return {
    ...actual,
    getMarketConfig: vi.fn(actual.getMarketConfig),
  };
});

const ratesPayload = {
  date: '2026-12-13',
  cny: {
    usd: 0.1497,
    eur: 0.1388,
    jpy: 24.13,
    gbp: 0.1157,
    hkd: 1.172,
    cny: 1,
    aud: 0.2297,
    cad: 0.2146,
  },
};

// 真实 currency-api xau.json 的字段语义：1 XAU = usd 美元 / cny 人民币（即 USD/oz、CNY/oz）
const xauPayload = {
  date: '2026-12-12',
  xau: {
    usd: 3713.64526963,
    cny: 24884.52761281,
  },
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status });
}

function localToday(): string {
  const d = new Date();
  const pad = (n: number) => n.toString().padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

describe('market service', () => {
  beforeEach(() => {
    clearMarketCache();
    vi.mocked(getMarketConfig).mockReturnValue({
      source: 'real',
      refreshIntervalMinutes: 10,
    });
    vi.stubGlobal('fetch', vi.fn());
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it('快照统一折算为 1 单位货币兑 CNY（接口原值 0.1497 取倒数）', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(jsonResponse(ratesPayload));

    const snapshot = await fetchRealRatesSnapshot();

    expect(snapshot.source).toBe('real');
    expect(snapshot.date).toBe('2026-12-13');
    expect(snapshot.rates.usd).toBeCloseTo(1 / 0.1497, 10);
    expect(snapshot.rates.cny).toBeCloseTo(1, 10);
    expect(Object.keys(snapshot.rates)).toHaveLength(8);

    const url = new URL(String(vi.mocked(fetch).mock.calls[0][0]));
    expect(url.pathname).toContain('/v1/currencies/cny.json');
    expect(url.pathname).toContain(`@${localToday()}`);
  });

  it('快照当天的按日端点尚未归档（404）时回退 @latest', async () => {
    vi.mocked(fetch)
      .mockResolvedValueOnce(jsonResponse({ error: 'not found' }, 404))
      .mockResolvedValueOnce(jsonResponse(ratesPayload));

    const snapshot = await fetchRealRatesSnapshot();

    const calls = vi.mocked(fetch).mock.calls;
    expect(calls).toHaveLength(2);
    expect(String(calls[0][0])).toContain(`@${localToday()}`);
    expect(String(calls[1][0])).toContain('@latest');
    expect(snapshot.date).toBe('2026-12-13');
    expect(snapshot.rates.usd).toBeCloseTo(1 / 0.1497, 10);
  });

  it('快照当天端点网络异常（连接中断）时仍回退 @latest，不直接降级 mock', async () => {
    vi.mocked(fetch)
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce(jsonResponse(ratesPayload));

    const snapshot = await fetchRealRatesSnapshot();

    const calls = vi.mocked(fetch).mock.calls;
    expect(calls).toHaveLength(2);
    expect(String(calls[0][0])).toContain(`@${localToday()}`);
    expect(String(calls[1][0])).toContain('@latest');
    expect(snapshot.source).toBe('real');
    expect(snapshot.rates.usd).toBeCloseTo(1 / 0.1497, 10);
  });

  it('黄金快照当天端点网络异常时回退 @latest 并恢复真实金价', async () => {
    vi.mocked(fetch)
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce(jsonResponse(xauPayload));

    const snapshot = await fetchRealGoldSnapshot();

    const calls = vi.mocked(fetch).mock.calls;
    expect(calls).toHaveLength(2);
    expect(String(calls[1][0])).toContain('@latest');
    expect(snapshot.source).toBe('real');
    expect(snapshot.prices[0].price).toBeCloseTo(3713.65, 2);
  });

  it('当天端点请求被取消时不再请求 @latest', async () => {
    const controller = new AbortController();
    vi.mocked(fetch).mockImplementationOnce(async () => {
      controller.abort();
      throw new DOMException('Aborted', 'AbortError');
    });

    await expect(fetchRealRatesSnapshot(controller.signal)).rejects.toMatchObject({
      name: 'AbortError',
    });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('任意货币对 = rates[base] / rates[target]（USD/CNY ≈ 6.68、EUR/USD ≈ 1.0785）', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(jsonResponse(ratesPayload));

    const snapshot = await fetchRealRatesSnapshot();
    const usdCny = snapshot.rates.usd / snapshot.rates.cny;
    const eurUsd = snapshot.rates.eur / snapshot.rates.usd;

    expect(usdCny).toBeCloseTo(6.68, 2);
    expect(usdCny).toBeGreaterThan(1);
    expect(eurUsd).toBeCloseTo((1 / 0.1388) / (1 / 0.1497), 3);
    expect(eurUsd).toBeGreaterThan(1);
  });

  it('缺少有效货币字段时抛错（由调用方降级 mock）', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(
      jsonResponse({ date: '2026-12-13', cny: { usd: 0.1497, eur: null } }),
    );

    await expect(fetchRealRatesSnapshot()).rejects.toThrow(/缺少有效汇率/);
  });

  it('黄金快照：XAU 现价换算 USD/oz 与 CNY/g，派生国内三品类', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(jsonResponse(xauPayload));

    const snapshot = await fetchRealGoldSnapshot();

    expect(snapshot.source).toBe('real');
    expect(snapshot.prices).toHaveLength(4);

    const spot = snapshot.prices[0];
    expect(spot.name).toBe('国际现货黄金');
    expect(spot.unit).toBe('美元/盎司');
    expect(spot.price).toBeCloseTo(3713.65, 2);

    const cnyGold = snapshot.prices.find((p) => p.name === '人民币计价金价')!;
    expect(cnyGold.unit).toBe('元/克');
    // xau.cny = 24884.53 CNY/oz → /31.1035 g ≈ 800.06 CNY/g
    expect(cnyGold.price).toBeCloseTo(800.06, 1);

    const td = snapshot.prices.find((p) => p.name === '黄金T+D')!;
    expect(td.price).toBeCloseTo(cnyGold.price * 1.006, 1);
    // 接口不提供 OHLC：置为 NaN，由 UI 显示「--」
    expect(Number.isNaN(spot.open)).toBe(true);
    expect(Number.isNaN(spot.high)).toBe(true);
    expect(Number.isNaN(spot.low)).toBe(true);
  });

  it('黄金历史：xau.usd 直接作为 USD/oz（不再取倒数），日期以 endDate 收尾', async () => {
    vi.mocked(fetch).mockImplementation(async () => jsonResponse(xauPayload));

    const points = await fetchRealGoldHistory(2, undefined, '2026-12-12');

    expect(points).toHaveLength(2);
    expect(points[0].price).toBeCloseTo(3713.65, 2);
    expect(points[0].price).toBeGreaterThan(1000);
    const urls = vi.mocked(fetch).mock.calls.map(([u]) => String(u));
    expect(urls[0]).toContain('@2026-12-11');
    expect(urls[1]).toContain('@2026-12-12');
  });

  it('汇率历史：逐日归一化后按 base/target 换算（USD/CNY ≈ 6.68），日期以 endDate 收尾', async () => {
    vi.mocked(fetch).mockImplementation(async () => jsonResponse(ratesPayload));

    const matrix = await fetchRealRateHistoryMatrix(2, undefined, '2026-12-15');
    const points = await fetchRealRateHistory('USD', 'CNY', 2, undefined, '2026-12-15');

    expect(matrix).toHaveLength(2);
    expect(matrix[0].rates.usd).toBeCloseTo(6.68, 2);
    expect(points).toHaveLength(2);
    expect(points[0].rate).toBeCloseTo(6.68, 2);
    expect(points[0].rate).toBeGreaterThan(1);
    expect(matrix[0].date).toBe('2026-12-14');
    expect(matrix[1].date).toBe('2026-12-15');
    const urls = vi.mocked(fetch).mock.calls.map(([u]) => String(u));
    expect(urls.some((u) => u.includes('@2026-12-14'))).toBe(true);
    expect(urls.some((u) => u.includes('@2026-12-15'))).toBe(true);
  });

  it('任何日期按日缓存：重叠窗口与重复拉取不重复请求', async () => {
    vi.mocked(fetch).mockImplementation(async () => jsonResponse(ratesPayload));

    const first = await fetchRealRateHistoryMatrix(3, undefined, '2026-12-15');
    expect(first).toHaveLength(3);
    expect(fetch).toHaveBeenCalledTimes(3);

    const overlap = await fetchRealRateHistoryMatrix(2, undefined, '2026-12-15');
    expect(overlap).toHaveLength(2);
    expect(fetch).toHaveBeenCalledTimes(3);

    await fetchRealRateHistory('USD', 'CNY', 3, undefined, '2026-12-15');
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it('黄金历史按日缓存：重复拉取不重复请求', async () => {
    vi.mocked(fetch).mockImplementation(async () => jsonResponse(xauPayload));

    const first = await fetchRealGoldHistory(2, undefined, '2026-12-12');
    expect(first).toHaveLength(2);
    expect(fetch).toHaveBeenCalledTimes(2);

    const second = await fetchRealGoldHistory(2, undefined, '2026-12-12');
    expect(second).toEqual(first);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('mock source 直接返回模拟数据且不发起 fetch', async () => {
    vi.mocked(getMarketConfig).mockReturnValue({
      source: 'mock',
      refreshIntervalMinutes: 10,
    });

    const rates = await getRatesData();
    const gold = await getGoldData();
    const goldRefreshed = await getGoldData(undefined, 1);

    expect(rates.source).toBe('mock');
    expect(gold.source).toBe('mock');
    expect(gold.prices).toHaveLength(4);
    expect(goldRefreshed.prices[0].price).not.toBe(gold.prices[0].price);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('真实汇率失败时降级为 mock', async () => {
    vi.mocked(fetch).mockRejectedValue(new Error('network unavailable'));
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    const result = await getRatesData();

    expect(result.source).toBe('mock');
    expect(result.rates.usd).toBeGreaterThan(0);
  });

  it('真实金价失败时降级为 mock', async () => {
    vi.mocked(fetch).mockRejectedValue(new Error('network unavailable'));
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    const result = await getGoldData();

    expect(result.source).toBe('mock');
    expect(result.prices).toHaveLength(4);
    expect(result.prices[0].price).toBeGreaterThan(0);
  });

  it('已取消的请求直接抛出，不降级 mock', async () => {
    const controller = new AbortController();
    controller.abort();

    await expect(getRatesData(controller.signal)).rejects.toMatchObject({
      name: 'AbortError',
    });
    expect(fetch).not.toHaveBeenCalled();
  });
});
