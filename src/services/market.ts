/**
 * 汇率 / 黄金行情服务层
 * 默认使用真实数据（免费无 Key API，浏览器直连）：
 * - 汇率：fawazahmed0/currency-api（jsDelivr CDN，含历史日期端点，CORS 开放）
 * - 黄金：currency-api 的 XAU 贵金属数据（现价 + 历史）；国内三品类由人民币金价 × 固定溢价派生
 * 真实请求失败时由调用方降级为 src/data 下的 mock。
 */
import {
  generateMockExchangeRate,
  roundRate,
} from '@/data/exchange';
import {
  generateMockGoldPrices,
  type IGoldPrice,
} from '@/data/gold';
import { getMarketConfig } from '@/config/market';

/** 汇率模块支持的 8 种货币（与 ExchangeSection 的 CURRENCIES 一致，小写） */
const CURRENCY_CODES = ['usd', 'eur', 'jpy', 'gbp', 'hkd', 'cny', 'aud', 'cad'] as const;
type CurrencyCode = (typeof CURRENCY_CODES)[number];

/** 单次拉取的全部汇率快照：统一为「1 单位该货币兑多少 CNY」，任意货币对 = rates[base] / rates[target] */
export interface MarketRatesSnapshot {
  /** 1 XXX = rates[xxx] CNY（如 cny = 1、usd ≈ 6.7） */
  rates: Record<CurrencyCode, number>;
  /** 数据日期（YYYY-MM-DD，来自 API） */
  date: string;
  source: 'mock' | 'real';
  fetchedAt: Date;
}

/** 黄金四品类快照 */
export interface MarketGoldSnapshot {
  prices: IGoldPrice[];
  /** 数据日期（YYYY-MM-DD，真实源来自 API，mock 源为本地当天） */
  date: string;
  source: 'mock' | 'real';
  fetchedAt: Date;
}

/** 金衡盎司 → 克 */
const TROY_OUNCE_GRAMS = 31.1034768;

/** 历史逐日请求并发上限，避免一次 30 天窗口对 CDN 发起突发并发 */
const HISTORY_CONCURRENCY = 6;

/** 历史行情按日缓存：历史日期数据不可变，跨 Tab 重挂载与重叠窗口复用，避免重复请求；超出上限按 FIFO 淘汰 */
const historyDayCache = new Map<string, unknown>();
const HISTORY_CACHE_MAX = 512;

export function clearMarketCache(): void {
  historyDayCache.clear();
}

function readHistoryCache<T>(key: string): { hit: true; value: T } | { hit: false } {
  if (!historyDayCache.has(key)) return { hit: false };
  return { hit: true, value: historyDayCache.get(key) as T };
}

function writeHistoryCache(key: string, value: unknown): void {
  if (!historyDayCache.has(key) && historyDayCache.size >= HISTORY_CACHE_MAX) {
    const oldest = historyDayCache.keys().next().value;
    if (oldest !== undefined) historyDayCache.delete(oldest);
  }
  historyDayCache.set(key, value);
}

/** 保持结果顺序的并发池 */
async function mapWithConcurrency<T, R>(
  items: T[],
  limit: number,
  worker: (item: T) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let nextIndex = 0;
  const workerCount = Math.max(1, Math.min(limit, items.length));
  await Promise.all(
    Array.from({ length: workerCount }, async () => {
      while (nextIndex < items.length) {
        const index = nextIndex++;
        results[index] = await worker(items[index]);
      }
    }),
  );
  return results;
}

/** 国内三品类相对国际现货的固定价差系数（人民币元/克，模拟国内升水与做市价差） */
const CNY_GOLD_PREMIUM: Record<string, number> = {
  '人民币计价金价': 1.0,
  '黄金T+D': 1.006,
  '纸黄金': 0.998,
};

function toFiniteNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    const error = new Error('行情请求已取消');
    error.name = 'AbortError';
    throw error;
  }
}

function throwIfFailed(res: Response, label: string): void {
  if (!res.ok) {
    throw new Error(`${label} 请求失败: ${res.status} ${res.statusText}`);
  }
}

/** jsDelivr CDN 地址：@latest 取最新，@YYYY-MM-DD 取历史 */
function currencyApiUrl(date: 'latest' | string, currency: string): string {
  const tag = date === 'latest' ? '@latest' : `@${date}`;
  return `https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api${tag}/v1/currencies/${currency}.json`;
}

/** 本地日期 YYYY-MM-DD（避免 toISOString 在 UTC+8 凌晨偏移到前一天） */
function formatLocalDate(d: Date): string {
  const pad = (n: number) => n.toString().padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function todayStr(): string {
  return formatLocalDate(new Date());
}

function isDateString(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);
}

/** 生成以 endDate 结尾（含）的连续 days 个日期；按 UTC 纯日历运算，不受本地时区影响 */
function dateStringsEndingAt(endDate: string, days: number): string[] {
  const [y, m, d] = endDate.split('-').map(Number);
  const base = Date.UTC(y, m - 1, d);
  const dates: string[] = [];
  for (let i = days - 1; i >= 0; i--) {
    dates.push(new Date(base - i * 86400000).toISOString().slice(0, 10));
  }
  return dates;
}

/** 快照优先取本地当天的按日端点（比 @latest 更新），当天不可用（非 2xx 或网络异常）时回退 @latest */
async function fetchCurrencySnapshotPayload(
  currency: string,
  label: string,
  signal?: AbortSignal,
): Promise<unknown> {
  throwIfAborted(signal);
  try {
    const todayRes = await fetch(currencyApiUrl(todayStr(), currency), { signal });
    if (todayRes.ok) return await todayRes.json();
  } catch (error) {
    const isAbort =
      signal?.aborted || (error as { name?: unknown } | null)?.name === 'AbortError';
    if (isAbort) throw error;
    // 当天端点网络异常（如 CDN 连接被重置/关闭）时继续尝试 @latest，避免直接降级 mock
  }
  const latestRes = await fetch(currencyApiUrl('latest', currency), { signal });
  throwIfFailed(latestRes, label);
  return latestRes.json();
}

/**
 * 拉取真实汇率快照。
 * currency-api 的 `cny.{code}` 语义是「1 CNY 可兑换多少 code」，
 * 这里统一取倒数折算为「1 单位 code 兑多少 CNY」，任意货币对 = rates[base] / rates[target]。
 */
export async function fetchRealRatesSnapshot(signal?: AbortSignal): Promise<MarketRatesSnapshot> {
  const payload = (await fetchCurrencySnapshotPayload('cny', 'currency-api', signal)) as {
    date?: unknown;
    cny?: Record<string, unknown>;
  };
  const rates = payload.cny;
  if (!rates) {
    throw new Error('currency-api 响应缺少 cny 基准数据');
  }

  const snapshot = {} as Record<CurrencyCode, number>;
  for (const code of CURRENCY_CODES) {
    const value = toFiniteNumber(rates[code]);
    if (value === null || value <= 0) {
      throw new Error(`currency-api 响应缺少有效汇率: ${code}`);
    }
    snapshot[code] = 1 / value;
  }

  return {
    rates: snapshot,
    date: typeof payload.date === 'string' ? payload.date : todayStr(),
    source: 'real',
    fetchedAt: new Date(),
  };
}

/** 拉取指定日期（YYYY-MM-DD）的真实汇率历史，输出与快照同语义的「1 单位货币兑多少 CNY」 */
async function fetchRealRateOnDate(date: string, signal?: AbortSignal): Promise<Record<CurrencyCode, number> | null> {
  throwIfAborted(signal);
  const cacheKey = `rate:${date}`;
  const cached = readHistoryCache<Record<CurrencyCode, number> | null>(cacheKey);
  if (cached.hit) return cached.value;

  try {
    const res = await fetch(currencyApiUrl(date, 'cny'), { signal });
    if (res.status === 404) {
      // 已过去的日期缺失属于上游永久缺口，缓存 null 避免重复 404；当天仍可稍后重试
      if (date < todayStr()) writeHistoryCache(cacheKey, null);
      return null;
    }
    throwIfFailed(res, 'currency-api history');
    const payload = (await res.json()) as { cny?: Record<string, unknown> };
    if (!payload.cny) return null;
    const day = {} as Record<CurrencyCode, number>;
    let valid = true;
    for (const code of CURRENCY_CODES) {
      const value = toFiniteNumber(payload.cny[code]);
      if (value === null || value <= 0) {
        valid = false;
        break;
      }
      day[code] = 1 / value;
    }
    if (!valid) return null;
    writeHistoryCache(cacheKey, day);
    return day;
  } catch (error) {
    if (signal?.aborted) throw error;
    return null;
  }
}

/**
 * 拉取真实黄金快照：XAU 现价 → 国际现货（USD/oz）→ 派生国内三品类（CNY/g）。
 * 克换算直接用接口自身的 cny/usd 比值，不依赖外部汇率参数。
 */
export async function fetchRealGoldSnapshot(
  signal?: AbortSignal,
): Promise<MarketGoldSnapshot> {
  const payload = (await fetchCurrencySnapshotPayload('xau', 'currency-api gold', signal)) as {
    date?: unknown;
    xau?: Record<string, unknown>;
  };
  if (!payload.xau) {
    throw new Error('currency-api 响应缺少 xau 数据');
  }

  // xau 基准响应语义：xau.usd / xau.cny 直接是「1 盎司黄金兑多少货币」
  // （实测 xau.usd ≈ 3713、xau.cny ≈ 24884，即 USD/oz 与 CNY/oz，不要再取倒数）。
  const usdPerOz = toFiniteNumber(payload.xau.usd);
  const cnyPerOz = toFiniteNumber(payload.xau.cny);
  if (usdPerOz === null || cnyPerOz === null || usdPerOz <= 0 || cnyPerOz <= 0) {
    throw new Error('currency-api xau 数据无效');
  }

  // 人民币金价（元/克）由同源 xau.cny（元/盎司）除以金衡盎司克重得到
  const cnyPerGram = cnyPerOz / TROY_OUNCE_GRAMS;
  const spotPrice = usdPerOz;

  const date = isDateString(payload.date) ? payload.date : todayStr();

  const prices: IGoldPrice[] = [
    {
      id: 'gold-real-spot',
      name: '国际现货黄金',
      unit: '美元/盎司',
      price: +spotPrice.toFixed(2),
      change: 0,
      changePercent: 0,
      // currency-api 只有现价没有 OHLC；置为 NaN，由 UI 显示「--」，避免把现价伪装成开/高/低
      high: Number.NaN,
      low: Number.NaN,
      open: Number.NaN,
      updateTime: date,
    },
  ];

  for (const [name, factor] of Object.entries(CNY_GOLD_PREMIUM)) {
    const price = cnyPerGram * factor;
    prices.push({
      id: `gold-real-${name}`,
      name,
      unit: '元/克',
      price: +price.toFixed(2),
      change: 0,
      changePercent: 0,
      high: Number.NaN,
      low: Number.NaN,
      open: Number.NaN,
      updateTime: date,
    });
  }

  return { prices, date, source: 'real', fetchedAt: new Date() };
}

/**
 * 拉取黄金历史走势（USD/oz，最多回看 days 天）。
 * endDate 默认本地当天；调用方传快照日期可保证历史尾点与现价同口径。
 * currency-api 的历史端点按天回退；某天缺失（CDN 未归档）则跳过该天；成功日期按日缓存。
 */
export async function fetchRealGoldHistory(
  days: number,
  signal?: AbortSignal,
  endDate?: string,
): Promise<Array<{ date: string; price: number }>> {
  const dates = dateStringsEndingAt(isDateString(endDate) ? endDate : todayStr(), days);

  const results = await mapWithConcurrency(dates, HISTORY_CONCURRENCY, async (date) => {
    throwIfAborted(signal);
    const cacheKey = `gold:${date}`;
    const cached = readHistoryCache<{ date: string; price: number } | null>(cacheKey);
    if (cached.hit) return cached.value;
    try {
      const res = await fetch(currencyApiUrl(date, 'xau'), { signal });
      if (res.status === 404) {
        if (date < todayStr()) writeHistoryCache(cacheKey, null);
        return null;
      }
      if (!res.ok) return null;
      const payload = (await res.json()) as { date?: unknown; xau?: Record<string, unknown> };
      // 与快照同语义：xau.usd 直接是 1 盎司黄金的美元价（USD/oz）
      const usdPerOz = toFiniteNumber(payload.xau?.usd);
      if (usdPerOz === null || usdPerOz <= 0) return null;
      const point = {
        date: typeof payload.date === 'string' ? payload.date : date,
        price: +usdPerOz.toFixed(2),
      };
      writeHistoryCache(cacheKey, point);
      return point;
    } catch (error) {
      if (signal?.aborted) throw error;
      return null;
    }
  });

  const points = results.filter((p): p is { date: string; price: number } => p !== null);
  if (points.length < 2) {
    throw new Error('currency-api 黄金历史数据不足');
  }
  return points;
}

/** 单日全量汇率快照（与 MarketRatesSnapshot.rates 同语义：1 单位货币兑 CNY） */
export interface MarketRateDay {
  date: string;
  rates: Record<CurrencyCode, number>;
}

/**
 * 拉取近 days 天的逐日全量汇率（1 单位货币兑 CNY）。
 * 一次拉取即可复用于任意货币对，避免常用货币对列表错用选中货币对的历史。
 */
export async function fetchRealRateHistoryMatrix(
  days: number,
  signal?: AbortSignal,
  endDate?: string,
): Promise<MarketRateDay[]> {
  const dates = dateStringsEndingAt(isDateString(endDate) ? endDate : todayStr(), days);

  const results = await mapWithConcurrency(dates, HISTORY_CONCURRENCY, async (date) => {
    const day = await fetchRealRateOnDate(date, signal);
    return day ? { date, rates: day } : null;
  });

  const points = results.filter((p): p is MarketRateDay => p !== null);
  if (points.length < 2) {
    throw new Error('currency-api 汇率历史数据不足');
  }
  return points;
}

/**
 * 汇率历史走势：指定货币对（1 base 兑多少 target），由逐日全量表换算。
 */
export async function fetchRealRateHistory(
  baseCurrency: string,
  targetCurrency: string,
  days: number,
  signal?: AbortSignal,
  endDate?: string,
): Promise<Array<{ date: string; rate: number }>> {
  const matrix = await fetchRealRateHistoryMatrix(days, signal, endDate);
  const baseKey = baseCurrency.toLowerCase() as CurrencyCode;
  const targetKey = targetCurrency.toLowerCase() as CurrencyCode;
  const points = matrix
    .filter(({ rates }) => rates[baseKey] > 0 && rates[targetKey] > 0)
    .map(({ date, rates }) => ({ date, rate: roundRate(rates[baseKey] / rates[targetKey]) }));
  if (points.length < 2) {
    throw new Error('currency-api 汇率历史数据不足');
  }
  return points;
}

/** 统一入口：汇率快照（真实失败降级 mock） */
export async function getRatesData(signal?: AbortSignal): Promise<MarketRatesSnapshot> {
  const cfg = getMarketConfig();
  if (cfg.source === 'mock') {
    return { rates: mockRatesSnapshot(), date: todayStr(), source: 'mock', fetchedAt: new Date() };
  }
  try {
    return await fetchRealRatesSnapshot(signal);
  } catch (error) {
    if (signal?.aborted) throw error;
    console.warn('[MarketService] 真实汇率获取失败，降级为 mock', error);
    return { rates: mockRatesSnapshot(), date: todayStr(), source: 'mock', fetchedAt: new Date() };
  }
}

/** 统一入口：黄金快照（真实失败降级 mock；mock/降级时 refreshKey 驱动不同模拟波动） */
export async function getGoldData(
  signal?: AbortSignal,
  refreshKey: number = 0,
): Promise<MarketGoldSnapshot> {
  const cfg = getMarketConfig();
  if (cfg.source === 'mock') {
    return { prices: generateMockGoldPrices(refreshKey), date: todayStr(), source: 'mock', fetchedAt: new Date() };
  }
  try {
    return await fetchRealGoldSnapshot(signal);
  } catch (error) {
    if (signal?.aborted) throw error;
    console.warn('[MarketService] 真实金价获取失败，降级为 mock', error);
    return { prices: generateMockGoldPrices(refreshKey), date: todayStr(), source: 'mock', fetchedAt: new Date() };
  }
}

/** mock 降级：从现有 mock 生成器拼出与真实快照同构的数据 */
function mockRatesSnapshot(): Record<CurrencyCode, number> {
  const codes = CURRENCY_CODES;
  const out = {} as Record<CurrencyCode, number>;
  for (const code of codes) {
    // 1 XXX 兑 CNY：mock 生成器以货币对输出，这里直接用 CNY→XXX 的倒数
    const mock = generateMockExchangeRate('CNY', code.toUpperCase(), 0);
    out[code] = 1 / mock.rate;
  }
  return out;
}
