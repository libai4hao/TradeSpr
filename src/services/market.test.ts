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

// Frankfurter 时间序列响应：base=CNY 时 rates[date][SYMBOL] 为「1 CNY 兑多少 SYMBOL」
const frankfurterPayload = {
  amount: 1,
  base: 'CNY',
  start_date: '2026-12-14',
  end_date: '2026-12-15',
  rates: {
    '2026-12-14': { AUD: 0.23, CAD: 0.215, EUR: 0.138, GBP: 0.116, HKD: 1.17, JPY: 24.1, USD: 0.1493 },
    '2026-12-15': { AUD: 0.2318, CAD: 0.2151, EUR: 0.1386, GBP: 0.1162, HKD: 1.1692, JPY: 24.14, USD: 0.1492 },
  },
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status });
}

function localToday(): string {
  return localDateDaysAgo(0);
}

function localDateDaysAgo(daysAgo: number): string {
  const now = new Date();
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - daysAgo);
  const pad = (n: number) => n.toString().padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function isFrankfurter(input: unknown): boolean {
  return String(input).includes('api.frankfurter.dev');
}

/** 模拟按日端点的回包：date 与请求 URL 中的 @YYYY-MM-DD 保持一致 */
function xauPayloadFor(input: unknown): ReturnType<typeof jsonResponse> {
  const match = /@(\d{4}-\d{2}-\d{2})/.exec(String(input));
  return jsonResponse({ ...xauPayload, date: match ? match[1] : xauPayload.date });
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

  it('快照当天按日端点尚未归档（404）时向前回看昨天的固定日期端点，不请求滚动的 @latest', async () => {
    vi.mocked(fetch)
      .mockResolvedValueOnce(jsonResponse({ error: 'not found' }, 404))
      .mockResolvedValueOnce(jsonResponse(ratesPayload));

    const snapshot = await fetchRealRatesSnapshot();

    const calls = vi.mocked(fetch).mock.calls;
    expect(calls).toHaveLength(2);
    expect(String(calls[0][0])).toContain(`@${localDateDaysAgo(0)}`);
    expect(String(calls[1][0])).toContain(`@${localDateDaysAgo(1)}`);
    expect(calls.some(([input]) => String(input).includes('@latest'))).toBe(false);
    expect(snapshot.date).toBe('2026-12-13');
    expect(snapshot.rates.usd).toBeCloseTo(1 / 0.1497, 10);
  });

  it('按日端点 200 但 payload 无效时继续回看前一天，不直接降级 mock', async () => {
    vi.mocked(fetch)
      .mockResolvedValueOnce(jsonResponse({ date: localDateDaysAgo(0), cny: {} }))
      .mockResolvedValueOnce(jsonResponse({ ...ratesPayload, date: localDateDaysAgo(1) }));

    const snapshot = await fetchRealRatesSnapshot();

    const calls = vi.mocked(fetch).mock.calls;
    expect(calls).toHaveLength(2);
    expect(String(calls[0][0])).toContain(`@${localDateDaysAgo(0)}`);
    expect(String(calls[1][0])).toContain(`@${localDateDaysAgo(1)}`);
    expect(calls.some(([input]) => String(input).includes('@latest'))).toBe(false);
    expect(snapshot.source).toBe('real');
    expect(snapshot.date).toBe(localDateDaysAgo(1));
    expect(snapshot.rates.usd).toBeCloseTo(1 / 0.1497, 10);
  });

  it('按日端点返回 5xx（非 404）时不再连续回看 4 个日期，直接回退 @latest', async () => {
    vi.mocked(fetch)
      .mockResolvedValueOnce(jsonResponse({ error: 'server error' }, 500))
      .mockResolvedValueOnce(jsonResponse(ratesPayload));

    const snapshot = await fetchRealRatesSnapshot();

    const calls = vi.mocked(fetch).mock.calls;
    expect(calls).toHaveLength(2);
    expect(String(calls[0][0])).toContain(`@${localDateDaysAgo(0)}`);
    expect(String(calls[1][0])).toContain('@latest');
    expect(snapshot.source).toBe('real');
    expect(snapshot.rates.usd).toBeCloseTo(1 / 0.1497, 10);
  });

  it('回看窗口内（今天起 4 个按日端点）全部不可用时才回退 @latest', async () => {
    vi.mocked(fetch)
      .mockResolvedValueOnce(jsonResponse({ error: 'not found' }, 404))
      .mockResolvedValueOnce(jsonResponse({ error: 'not found' }, 404))
      .mockResolvedValueOnce(jsonResponse({ error: 'not found' }, 404))
      .mockResolvedValueOnce(jsonResponse({ error: 'not found' }, 404))
      .mockResolvedValueOnce(jsonResponse(ratesPayload));

    const snapshot = await fetchRealRatesSnapshot();

    const calls = vi.mocked(fetch).mock.calls;
    expect(calls).toHaveLength(5);
    for (let daysAgo = 0; daysAgo <= 3; daysAgo++) {
      expect(String(calls[daysAgo][0])).toContain(`@${localDateDaysAgo(daysAgo)}`);
    }
    expect(String(calls[4][0])).toContain('@latest');
    expect(snapshot.source).toBe('real');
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

  it('按日端点与 latest 都缺少有效货币字段时抛错（由调用方降级 mock）', async () => {
    vi.mocked(fetch).mockImplementation(async () =>
      jsonResponse({ date: '2026-12-13', cny: { usd: 0.1497, eur: null } }),
    );

    await expect(fetchRealRatesSnapshot()).rejects.toThrow(/最新快照字段无效|缺少有效汇率/);
  });

  it('黄金快照：XAU 现价换算 USD/oz 与 CNY/g，国内 T+D / 纸黄金标记为估算', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(jsonResponse(xauPayload));

    const snapshot = await fetchRealGoldSnapshot();

    expect(snapshot.source).toBe('real');
    expect(snapshot.prices).toHaveLength(4);

    const spot = snapshot.prices[0];
    expect(spot.name).toBe('国际现货黄金');
    expect(spot.unit).toBe('美元/盎司');
    expect(spot.price).toBeCloseTo(3713.65, 2);
    expect(spot.estimated).toBeFalsy();

    const cnyGold = snapshot.prices.find((p) => p.name === '人民币计价金价')!;
    expect(cnyGold.unit).toBe('元/克');
    // xau.cny = 24884.53 CNY/oz → /31.1035 g ≈ 800.06 CNY/g
    expect(cnyGold.price).toBeCloseTo(800.06, 1);
    expect(cnyGold.estimated).toBeFalsy();

    const td = snapshot.prices.find((p) => p.name === '黄金T+D')!;
    expect(td.price).toBeCloseTo(cnyGold.price * 1.006, 1);
    expect(td.estimated).toBe(true);

    const paper = snapshot.prices.find((p) => p.name === '纸黄金')!;
    expect(paper.price).toBeCloseTo(cnyGold.price * 0.998, 1);
    expect(paper.estimated).toBe(true);

    // 接口不提供 OHLC：置为 NaN，由 UI 隐藏开/高/低整行
    expect(Number.isNaN(spot.open)).toBe(true);
    expect(Number.isNaN(spot.high)).toBe(true);
    expect(Number.isNaN(spot.low)).toBe(true);
  });

  it('黄金历史：xau.usd 直接作为 USD/oz（不再取倒数），日期以 endDate 收尾', async () => {
    vi.mocked(fetch).mockImplementation(async (input) => xauPayloadFor(input));

    const result = await fetchRealGoldHistory(2, undefined, '2026-12-12');

    expect(result.points).toHaveLength(2);
    expect(result.missingDates).toEqual([]);
    expect(result.points[0].price).toBeCloseTo(3713.65, 2);
    expect(result.points[0].price).toBeGreaterThan(1000);
    expect(result.points[0].date).toBe('2026-12-11');
    expect(result.points[1].date).toBe('2026-12-12');
    const urls = vi.mocked(fetch).mock.calls.map(([u]) => String(u));
    expect(urls[0]).toContain('@2026-12-11');
    expect(urls[1]).toContain('@2026-12-12');
  });

  it('黄金历史缺失日期（上游 404）被记入 missingDates 并显式告警', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    vi.mocked(fetch).mockImplementation(async (input) => {
      if (String(input).includes('@2026-12-11')) return jsonResponse({ error: 'not found' }, 404);
      return xauPayloadFor(input);
    });

    const result = await fetchRealGoldHistory(3, undefined, '2026-12-12');

    expect(result.points).toHaveLength(2);
    expect(result.missingDates).toEqual(['2026-12-11']);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('404'));
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('缺少 1 天行情'));
  });

  it('汇率历史：优先 Frankfurter 一次请求返回区间时间序列并归一化，缺失仅按工作日判断', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(jsonResponse(frankfurterPayload));

    const matrix = await fetchRealRateHistoryMatrix(7, undefined, '2026-12-15');

    expect(fetch).toHaveBeenCalledTimes(1);
    const url = new URL(String(vi.mocked(fetch).mock.calls[0][0]));
    expect(url.hostname).toBe('api.frankfurter.dev');
    expect(url.pathname).toContain('/2026-12-09..2026-12-15');
    expect(url.searchParams.get('base')).toBe('CNY');
    expect(url.searchParams.get('symbols')).toBe('USD,EUR,JPY,GBP,HKD,AUD,CAD');

    expect(matrix.days).toHaveLength(2);
    expect(matrix.days[0].date).toBe('2026-12-14');
    expect(matrix.days[0].rates.cny).toBe(1);
    expect(matrix.days[0].rates.usd).toBeCloseTo(1 / 0.1493, 6);
    expect(matrix.days[1].rates.usd).toBeCloseTo(1 / 0.1492, 6);
    // 12-12/12-13 为周末不计缺失；12-09 ~ 12-11 三个工作日无报价
    expect(matrix.missingDates).toEqual(['2026-12-09', '2026-12-10', '2026-12-11']);
  });

  it('Frankfurter 不可用时回退 currency-api 逐日归一化，日期以 endDate 收尾', async () => {
    vi.mocked(fetch).mockImplementation(async (input) => {
      if (isFrankfurter(input)) return jsonResponse({ error: 'bad gateway' }, 502);
      return jsonResponse(ratesPayload);
    });

    const matrix = await fetchRealRateHistoryMatrix(2, undefined, '2026-12-15');
    const points = await fetchRealRateHistory('USD', 'CNY', 2, undefined, '2026-12-15');

    expect(matrix.days).toHaveLength(2);
    expect(matrix.days[0].rates.usd).toBeCloseTo(6.68, 2);
    expect(points.points).toHaveLength(2);
    expect(points.points[0].rate).toBeCloseTo(6.68, 2);
    expect(points.points[0].rate).toBeGreaterThan(1);
    expect(matrix.days[0].date).toBe('2026-12-14');
    expect(matrix.days[1].date).toBe('2026-12-15');
    const urls = vi.mocked(fetch).mock.calls.map(([u]) => String(u));
    expect(urls.some((u) => u.includes('@2026-12-14'))).toBe(true);
    expect(urls.some((u) => u.includes('@2026-12-15'))).toBe(true);
  });

  it('currency-api 逐日回退路径：按日缓存（含持久化到 localStorage），重叠窗口不重复请求', async () => {
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => { store.set(k, v); },
      removeItem: (k: string) => { store.delete(k); },
    });
    vi.mocked(fetch).mockImplementation(async (input) => {
      if (isFrankfurter(input)) return jsonResponse({ error: 'bad gateway' }, 502);
      return jsonResponse(ratesPayload);
    });

    const first = await fetchRealRateHistoryMatrix(3, undefined, '2026-12-15');
    expect(first.days).toHaveLength(3);
    const callsAfterFirst = vi.mocked(fetch).mock.calls.length;
    expect(callsAfterFirst).toBe(4); // 1 次 Frankfurter 失败 + 3 天逐日
    expect(store.size).toBe(1);
    expect(JSON.parse(store.get('tradespar:market-history-cache:v1')!)).toHaveProperty('rate:2026-12-15');

    const overlap = await fetchRealRateHistoryMatrix(2, undefined, '2026-12-15');
    expect(overlap.days).toHaveLength(2);
    // 仅多一次 Frankfurter 探测，逐日历史全部命中缓存
    expect(vi.mocked(fetch).mock.calls.length).toBe(callsAfterFirst + 1);

    await fetchRealRateHistory('USD', 'CNY', 3, undefined, '2026-12-15');
    expect(vi.mocked(fetch).mock.calls.length).toBe(callsAfterFirst + 2);
  });

  it('黄金历史按日缓存：重复拉取不重复请求', async () => {
    vi.mocked(fetch).mockImplementation(async (input) => xauPayloadFor(input));

    const first = await fetchRealGoldHistory(2, undefined, '2026-12-12');
    expect(first.points).toHaveLength(2);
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