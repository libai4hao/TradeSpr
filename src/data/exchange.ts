// EXPORTS: IExchangeRate, generateMockExchangeRate, generateMockRateHistory, rateDecimals, roundRate

export interface IExchangeRate {
  id: string;
  baseCurrency: string;
  targetCurrency: string;
  pair: string;
  rate: number;
  change: number;
  changePercent: number;
  trend: 'up' | 'down' | 'flat';
  updatedAt: string;
  /** 涨跌所依据的历史是否已就绪；false 时 change/changePercent 只是占位，UI 不得当作真实涨跌展示 */
  historyReady?: boolean;
}

export interface IRateHistoryPoint {
  date: string;
  rate: number;
}

/** 小汇率（如 JPY/CNY ≈ 0.0414）保留 6 位小数，避免 4 位舍入吃掉涨跌幅；其余保持 4 位 */
export function rateDecimals(value: number): number {
  const abs = Math.abs(value);
  return abs > 0 && abs < 0.1 ? 6 : 4;
}

export function roundRate(value: number): number {
  return +value.toFixed(rateDecimals(value));
}

const CURRENCY_NAMES: Record<string, string> = {
  USD: '美元',
  EUR: '欧元',
  JPY: '日元',
  GBP: '英镑',
  HKD: '港币',
  CNY: '人民币',
  AUD: '澳元',
  CAD: '加元',
  SGD: '新加坡元',
  KRW: '韩元',
};

// 各货币对基准汇率（对齐 2026-12 真实行情量级，降级 mock 时不出现汇率断层）
const BASE_RATES: Record<string, number> = {
  'USD-CNY': 6.7008,
  'EUR-CNY': 7.215,
  'JPY-CNY': 0.041419,
  'GBP-CNY': 8.6082,
  'HKD-CNY': 0.8553,
  'AUD-CNY': 4.3148,
  'CAD-CNY': 4.6484,
  'SGD-CNY': 5.38,
  'KRW-CNY': 0.0053,
  'USD-EUR': 0.9287,
  'USD-JPY': 161.78,
  'USD-GBP': 0.7784,
  'EUR-USD': 1.0767,
  'GBP-USD': 1.2846,
};

function formatTime(date: Date): string {
  const pad = (n: number) => n.toString().padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

function formatDate(date: Date): string {
  const pad = (n: number) => n.toString().padStart(2, '0');
  return `${pad(date.getMonth() + 1)}/${pad(date.getDate())}`;
}

function seededRandom(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 9301 + 49297) % 233280;
    return s / 233280;
  };
}

function getBaseRate(base: string, target: string): number {
  if (base === target) return 1;
  const key = `${base}-${target}`;
  if (BASE_RATES[key]) return BASE_RATES[key];
  // 反向
  const reverseKey = `${target}-${base}`;
  if (BASE_RATES[reverseKey]) return 1 / BASE_RATES[reverseKey];
  // 通过 CNY 中转
  const baseToCNY = BASE_RATES[`${base}-CNY`] ?? (BASE_RATES[`CNY-${base}`] ? 1 / BASE_RATES[`CNY-${base}`] : 1);
  const cnyToTarget = BASE_RATES[`CNY-${target}`] ?? (BASE_RATES[`${target}-CNY`] ? 1 / BASE_RATES[`${target}-CNY`] : 1);
  return baseToCNY * cnyToTarget || 1;
}

export function generateMockExchangeRate(
  baseCurrency: string,
  targetCurrency: string,
  refreshKey: number = 0,
): IExchangeRate {
  const baseRate = getBaseRate(baseCurrency, targetCurrency);
  const seed =
    baseCurrency.charCodeAt(0) * 256 + targetCurrency.charCodeAt(0) + refreshKey * 7;
  const rand = seededRandom(seed);

  // ±0.8% 波动
  const isSameCurrency = baseCurrency === targetCurrency;
  const fluctuation = isSameCurrency ? 0 : (rand() - 0.5) * 0.016;
  const rate = roundRate(baseRate * (1 + fluctuation));

  // 与真实源同口径：涨跌为近 7 天区间首尾变化（模拟历史尾点锚定当前汇率）；同币种恒为持平
  let change = 0;
  let changePercent = 0;
  if (!isSameCurrency) {
    const history = generateMockRateHistory(baseCurrency, targetCurrency, 7, refreshKey, rate);
    const first = history[0]?.rate ?? rate;
    change = roundRate(rate - first);
    changePercent = first > 0 ? +(((rate - first) / first) * 100).toFixed(2) : 0;
  }
  const trend: 'up' | 'down' | 'flat' = change > 0 ? 'up' : change < 0 ? 'down' : 'flat';

  const baseName = CURRENCY_NAMES[baseCurrency] ?? baseCurrency;
  const targetName = CURRENCY_NAMES[targetCurrency] ?? targetCurrency;

  return {
    id: `${baseCurrency}-${targetCurrency}-${refreshKey}`,
    baseCurrency,
    targetCurrency,
    pair: `${baseName}/${targetName}`,
    rate,
    change,
    changePercent,
    trend,
    updatedAt: formatTime(new Date()),
  };
}

export function generateMockRateHistory(
  baseCurrency: string,
  targetCurrency: string,
  days: number,
  refreshKey: number = 0,
  currentRate?: number,
): IRateHistoryPoint[] {
  const baseRate = getBaseRate(baseCurrency, targetCurrency);
  const seed =
    baseCurrency.charCodeAt(1) * 1000 + targetCurrency.charCodeAt(1) + refreshKey * 13;
  const rand = seededRandom(seed);

  const points: IRateHistoryPoint[] = [];
  let rate = baseRate * (1 - 0.02 + rand() * 0.01); // 起始略低

  const today = new Date();
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(today);
    d.setDate(today.getDate() - i);
    // 每天 ±0.5% 随机游走
    const dayChange = (rand() - 0.48) * 0.01;
    rate = rate * (1 + dayChange);
    points.push({
      date: formatDate(d),
      rate: roundRate(rate),
    });
  }

  if (currentRate !== undefined && Number.isFinite(currentRate) && rate !== 0) {
    const scale = currentRate / rate;
    for (const point of points) {
      point.rate = roundRate(point.rate * scale);
    }
  }

  return points;
}
