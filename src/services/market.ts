/**
 * 汇率 / 黄金行情服务层
 * 默认使用真实数据（免费无 Key API，浏览器直连）：
 * - 汇率：fawazahmed0/currency-api（现价快照，jsDelivr CDN）+ Frankfurter（ECB 时间序列，一次请求拉全区间）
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
import { withTimeout } from '@/lib/fetch-timeout';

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

/** 单日全量汇率快照（与 MarketRatesSnapshot.rates 同语义：1 单位货币兑 CNY） */
export interface MarketRateDay {
  date: string;
  rates: Record<CurrencyCode, number>;
}

/** 汇率历史矩阵：逐日数据 + 缺失日期（上游 404 / 无报价） */
export interface RateHistoryMatrix {
  days: MarketRateDay[];
  missingDates: string[];
}

/** 黄金历史走势：逐日现货价 + 缺失日期（上游 404 / 无报价） */
export interface GoldHistoryPoint {
  date: string;
  price: number;
}

export interface GoldHistoryResult {
  points: GoldHistoryPoint[];
  missingDates: string[];
}

/** 金衡盎司 → 克 */
const TROY_OUNCE_GRAMS = 31.1034768;

/** 历史逐日请求并发上限（仅 currency-api 逐日回退路径使用） */
const HISTORY_CONCURRENCY = 6;

/** Frankfurter（ECB 参考汇率，CORS 开放）时间序列接口，一次请求返回区间内全部交易日 */
const FRANKFURTER_API = 'https://api.frankfurter.dev/v1';
/** 除 CNY 基准外的 7 个币种 */
const FRANKFURTER_SYMBOLS = ['USD', 'EUR', 'JPY', 'GBP', 'HKD', 'AUD', 'CAD'] as const;

/** 历史行情按日缓存：历史日期数据不可变，跨 Tab / 刷新 / 重新访问复用；超出上限按 FIFO 淘汰，并持久化到 localStorage */
const historyDayCache = new Map<string, unknown>();
const HISTORY_CACHE_MAX = 512;
const HISTORY_CACHE_STORAGE_KEY = 'tradespar:market-history-cache:v1';
let cacheHydrated = false;

function hydrateHistoryCache(): void {
  if (cacheHydrated) return;
  cacheHydrated = true;
  try {
    const raw = globalThis.localStorage?.getItem(HISTORY_CACHE_STORAGE_KEY);
    if (!raw) return;
    const stored = JSON.parse(raw) as Record<string, unknown>;
    for (const [key, value] of Object.entries(stored)) {
      if (historyDayCache.size >= HISTORY_CACHE_MAX) break;
      historyDayCache.set(key, value);
    }
  } catch {
    // 存储不可用或内容损坏：仅使用内存缓存
  }
}

function persistHistoryCache(): void {
  try {
    globalThis.localStorage?.setItem(
      HISTORY_CACHE_STORAGE_KEY,
      JSON.stringify(Object.fromEntries(historyDayCache)),
    );
  } catch {
    // 隐私模式或配额不足：持久化失败不影响本次会话
  }
}

export function clearMarketCache(): void {
  historyDayCache.clear();
  cacheHydrated = true;
  try {
    globalThis.localStorage?.removeItem(HISTORY_CACHE_STORAGE_KEY);
  } catch {
    // 存储不可用：忽略
  }
}

function readHistoryCache<T>(key: string): { hit: true; value: T } | { hit: false } {
  hydrateHistoryCache();
  if (!historyDayCache.has(key)) return { hit: false };
  return { hit: true, value: historyDayCache.get(key) as T };
}

function writeHistoryCache(key: string, value: unknown): void {
  hydrateHistoryCache();
  if (!historyDayCache.has(key) && historyDayCache.size >= HISTORY_CACHE_MAX) {
    const oldest = historyDayCache.keys().next().value;
    if (oldest !== undefined) historyDayCache.delete(oldest);
  }
  historyDayCache.set(key, value);
  persistHistoryCache();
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

/**
 * 国内三品类相对国际现货的价差系数（人民币元/克）：
 * 人民币计价金价 = xau.cny / 克重；黄金T+D、纸黄金为在人民币金价上乘固定系数的**估算值**。
 */
const CNY_GOLD_PREMIUM: Array<{ name: string; factor: number; estimated: boolean }> = [
  { name: '人民币计价金价', factor: 1.0, estimated: false },
  { name: '黄金T+D', factor: 1.006, estimated: true },
  { name: '纸黄金', factor: 0.998, estimated: true },
];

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

/** 周一至周五（ECB 仅工作日报价） */
function isWeekday(date: string): boolean {
  const [y, m, d] = date.split('-').map(Number);
  const day = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return day >= 1 && day <= 5;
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

/** 快照按日端点向前回看的天数（currency-api 通常在 T-1 ~ T-2 才归档当日数据） */
const SNAPSHOT_DATE_LOOKBACK_DAYS = 3;

type SnapshotValidator = (payload: unknown) => boolean;

/** 汇率快照有效性：cny 下 8 个币种都必须是有限正数 */
function isValidRatesPayload(payload: unknown): boolean {
  if (!payload || typeof payload !== 'object') return false;
  const rates = (payload as { cny?: Record<string, unknown> }).cny;
  if (!rates || typeof rates !== 'object') return false;
  return CURRENCY_CODES.every((code) => {
    const value = toFiniteNumber(rates[code]);
    return value !== null && value > 0;
  });
}

/** 黄金快照有效性：xau.usd / xau.cny 必须是有限正数 */
function isValidGoldPayload(payload: unknown): boolean {
  if (!payload || typeof payload !== 'object') return false;
  const xau = (payload as { xau?: Record<string, unknown> }).xau;
  if (!xau || typeof xau !== 'object') return false;
  const usd = toFiniteNumber(xau.usd);
  const cny = toFiniteNumber(xau.cny);
  return usd !== null && usd > 0 && cny !== null && cny > 0;
}

function dateStringDaysAgo(daysAgo: number): string {
  const now = new Date();
  return formatLocalDate(new Date(now.getFullYear(), now.getMonth(), now.getDate() - daysAgo));
}

/**
 * 快照优先按「明确日期」端点从今天逐日向前找第一个已发布的数据（最多回看 3 天）。
 * 这样同一天内重复访问总是命中同一个固定版本，不会被 @latest 的滚动 CDN 版本左右；
 * 只有所有按日端点都不可用时才回退 @latest。
 */
async function fetchCurrencySnapshotPayload(
  currency: string,
  label: string,
  signal?: AbortSignal,
  isValid?: SnapshotValidator,
): Promise<unknown> {
  throwIfAborted(signal);
  for (let daysAgo = 0; daysAgo <= SNAPSHOT_DATE_LOOKBACK_DAYS; daysAgo++) {
    const date = dateStringDaysAgo(daysAgo);
    try {
      const res = await fetch(currencyApiUrl(date, currency), { signal: withTimeout(signal) });
      if (res.ok) {
        const payload = await res.json();
        // 200 但 payload 无效（空/缺字段）时继续回看前一天，而不是直接降级 mock
        if (!isValid || isValid(payload)) return payload;
        continue;
      }
      // 仅「当天尚未归档」的 404 继续向前找；5xx 等其它异常连续回看无意义，直接回退 @latest
      if (res.status !== 404) break;
      // 非 2xx（如当天尚未归档的 404）继续向前找一天
    } catch (error) {
      const isAbort =
        signal?.aborted || (error as { name?: unknown } | null)?.name === 'AbortError';
      if (isAbort) throw error;
      // 网络层异常（如 CDN 连接被重置/超时）时连续重试无意义，直接回退 @latest
      break;
    }
  }
  const latestRes = await fetch(currencyApiUrl('latest', currency), { signal: withTimeout(signal) });
  throwIfFailed(latestRes, label);
  const latestPayload = await latestRes.json();
  if (isValid && !isValid(latestPayload)) {
    throw new Error(`${label} 最新快照字段无效`);
  }
  return latestPayload;
}

/**
 * 拉取真实汇率快照。
 * currency-api 的 `cny.{code}` 语义是「1 CNY 可兑换多少 code」，
 * 这里统一取倒数折算为「1 单位 code 兑多少 CNY」，任意货币对 = rates[base] / rates[target]。
 */
export async function fetchRealRatesSnapshot(signal?: AbortSignal): Promise<MarketRatesSnapshot> {
  const payload = (await fetchCurrencySnapshotPayload('cny', 'currency-api', signal, isValidRatesPayload)) as {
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
    const res = await fetch(currencyApiUrl(date, 'cny'), { signal: withTimeout(signal) });
    if (res.status === 404) {
      console.warn(`[MarketService] 汇率历史上游 404，跳过该日: ${date}`);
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

function frankfurterHistoryUrl(startDate: string, endDate: string): string {
  const symbols = FRANKFURTER_SYMBOLS.join(',');
  return `${FRANKFURTER_API}/${startDate}..${endDate}?base=CNY&symbols=${symbols}`;
}

/**
 * 一次请求拉取汇率区间时间序列（ECB 仅工作日报价）。
 * 接口语义与 currency-api 相同（1 CNY 兑多少 code），这里取倒数归一化为「1 单位 code 兑 CNY」。
 * 失败 / 响应非法时返回 null，由调用方回退 currency-api 逐日拉取。
 */
async function fetchFrankfurterRateHistory(
  dates: string[],
  signal?: AbortSignal,
): Promise<MarketRateDay[] | null> {
  throwIfAborted(signal);
  const startDate = dates[0];
  const endDate = dates[dates.length - 1];
  if (!startDate || !endDate) return null;
  try {
    const res = await fetch(frankfurterHistoryUrl(startDate, endDate), {
      signal: withTimeout(signal),
    });
    if (!res.ok) return null;
    const payload = (await res.json()) as {
      base?: unknown;
      rates?: Record<string, Record<string, unknown>>;
    };
    if (payload.base !== 'CNY' || !payload.rates || typeof payload.rates !== 'object') return null;
    const days: MarketRateDay[] = [];
    for (const date of Object.keys(payload.rates).sort()) {
      if (!isDateString(date)) continue;
      const dayRates = payload.rates[date];
      if (!dayRates || typeof dayRates !== 'object') return null;
      const day = { cny: 1 } as Record<CurrencyCode, number>;
      for (const symbol of FRANKFURTER_SYMBOLS) {
        const value = toFiniteNumber(dayRates[symbol]);
        if (value === null || value <= 0) return null;
        day[symbol.toLowerCase() as CurrencyCode] = 1 / value;
      }
      days.push({ date, rates: day });
    }
    return days.length > 0 ? days : null;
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
  const payload = (await fetchCurrencySnapshotPayload('xau', 'currency-api gold', signal, isValidGoldPayload)) as {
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
      // currency-api 只有现价没有 OHLC；置为 NaN，由 UI 隐藏开/高/低整行
      high: Number.NaN,
      low: Number.NaN,
      open: Number.NaN,
      updateTime: date,
    },
  ];

  for (const { name, factor, estimated } of CNY_GOLD_PREMIUM) {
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
      estimated,
    });
  }

  return { prices, date, source: 'real', fetchedAt: new Date() };
}

/**
 * 拉取黄金历史走势（USD/oz，最多回看 days 天）。
 * endDate 默认本地当天；调用方传快照日期可保证历史尾点与现价同口径。
 * currency-api 的历史端点按天回退（上游无时间序列端点）；某天缺失（404 / 无数据）则跳过并记入 missingDates；
 * 成功日期按日缓存（含 localStorage 持久化），刷新与再次访问不再重复请求。
 */
export async function fetchRealGoldHistory(
  days: number,
  signal?: AbortSignal,
  endDate?: string,
): Promise<GoldHistoryResult> {
  const dates = dateStringsEndingAt(isDateString(endDate) ? endDate : todayStr(), days);

  const results = await mapWithConcurrency(dates, HISTORY_CONCURRENCY, async (date) => {
    throwIfAborted(signal);
    const cacheKey = `gold:${date}`;
    const cached = readHistoryCache<GoldHistoryPoint | null>(cacheKey);
    if (cached.hit) return cached.value;
    try {
      const res = await fetch(currencyApiUrl(date, 'xau'), { signal: withTimeout(signal) });
      if (res.status === 404) {
        console.warn(`[MarketService] 黄金历史上游 404，跳过该日: ${date}`);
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

  const points = results.filter((p): p is GoldHistoryPoint => p !== null);
  if (points.length < 2) {
    throw new Error('currency-api 黄金历史数据不足');
  }
  const returned = new Set(points.map((p) => p.date));
  const missingDates = dates.filter((d) => !returned.has(d));
  if (missingDates.length > 0) {
    console.warn(
      `[MarketService] 黄金历史缺少 ${missingDates.length} 天行情: ${missingDates.join(', ')}`,
    );
  }
  return { points, missingDates };
}

/**
 * 拉取近 days 天的逐日全量汇率（1 单位货币兑 CNY）。
 * 优先 Frankfurter 一次请求返回时间序列；不可用时回退 currency-api 逐日拉取（并发池 + 按日缓存）。
 */
export async function fetchRealRateHistoryMatrix(
  days: number,
  signal?: AbortSignal,
  endDate?: string,
): Promise<RateHistoryMatrix> {
  const dates = dateStringsEndingAt(isDateString(endDate) ? endDate : todayStr(), days);

  const frankfurterDays = await fetchFrankfurterRateHistory(dates, signal);
  if (frankfurterDays) {
    const returned = new Set(frankfurterDays.map((d) => d.date));
    // ECB 仅工作日报价，缺失按工作日判断
    const missingDates = dates.filter((d) => isWeekday(d) && !returned.has(d));
    if (missingDates.length > 0) {
      console.warn(
        `[MarketService] 汇率历史缺少 ${missingDates.length} 个交易日报价: ${missingDates.join(', ')}`,
      );
    }
    return { days: frankfurterDays, missingDates };
  }

  const results = await mapWithConcurrency(dates, HISTORY_CONCURRENCY, async (date) => {
    const day = await fetchRealRateOnDate(date, signal);
    return day ? { date, rates: day } : null;
  });

  const points = results.filter((p): p is MarketRateDay => p !== null);
  if (points.length < 2) {
    throw new Error('currency-api 汇率历史数据不足');
  }
  const returned = new Set(points.map((p) => p.date));
  const missingDates = dates.filter((d) => !returned.has(d));
  if (missingDates.length > 0) {
    console.warn(
      `[MarketService] 汇率历史缺少 ${missingDates.length} 天行情: ${missingDates.join(', ')}`,
    );
  }
  return { days: points, missingDates };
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
): Promise<{ points: Array<{ date: string; rate: number }>; missingDates: string[] }> {
  const matrix = await fetchRealRateHistoryMatrix(days, signal, endDate);
  const baseKey = baseCurrency.toLowerCase() as CurrencyCode;
  const targetKey = targetCurrency.toLowerCase() as CurrencyCode;
  const points = matrix.days
    .filter(({ rates }) => rates[baseKey] > 0 && rates[targetKey] > 0)
    .map(({ date, rates }) => ({ date, rate: roundRate(rates[baseKey] / rates[targetKey]) }));
  if (points.length < 2) {
    throw new Error('currency-api 汇率历史数据不足');
  }
  return { points, missingDates: matrix.missingDates };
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