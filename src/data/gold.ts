// EXPORTS: IGoldPrice, MOCK_GOLD_PRICES, generateMockGoldPrices, generateMockGoldHistory

export interface IGoldPrice {
  id: string;
  name: string;
  unit: string;
  price: number;
  change: number;
  changePercent: number;
  high: number;
  low: number;
  open: number;
  updateTime: string;
  /** 估算值标记（真实源的黄金 T+D / 纸黄金由现货价乘固定系数派生，并非真实报价） */
  estimated?: boolean;
}

export interface IGoldHistoryPoint {
  date: string;
  price: number;
}

// 基准价对齐真实行情量级（2026-12 实测 ≈3713.65 美元/盎司、800.06 元/克），降级 mock 时不出现价格断层
const GOLD_BASE: Array<{ name: string; unit: string; basePrice: number }> = [
  { name: '国际现货黄金', unit: '美元/盎司', basePrice: 3713.65 },
  { name: '人民币计价金价', unit: '元/克', basePrice: 800.06 },
  { name: '黄金T+D', unit: '元/克', basePrice: 804.86 },
  { name: '纸黄金', unit: '元/克', basePrice: 798.46 },
];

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

export function generateMockGoldPrices(refreshKey: number = 0): IGoldPrice[] {
  return GOLD_BASE.map((item, idx) => {
    const seed = idx * 1000 + refreshKey * 7;
    const rand = seededRandom(seed);

    // ±0.6% 波动
    const fluctuation = (rand() - 0.5) * 0.012;
    const price = +(item.basePrice * (1 + fluctuation)).toFixed(2);
    const open = +(item.basePrice * (1 + (rand() - 0.55) * 0.006)).toFixed(2);
    const high = +(Math.max(price, open) * (1 + rand() * 0.004)).toFixed(2);
    const low = +(Math.min(price, open) * (1 - rand() * 0.004)).toFixed(2);

    // 与真实源同口径：涨跌为近 30 天区间首尾变化（模拟历史尾点锚定当前价）
    const history = generateMockGoldHistory(idx, 30, refreshKey, price);
    const first = history[0]?.price ?? open;
    const change = +(price - first).toFixed(2);
    const changePercent = first > 0 ? +(((price - first) / first) * 100).toFixed(2) : 0;

    return {
      id: `gold-${idx}-${refreshKey}`,
      name: item.name,
      unit: item.unit,
      price,
      change,
      changePercent,
      high,
      low,
      open,
      updateTime: formatTime(new Date()),
    };
  });
}

export function generateMockGoldHistory(
  index: number,
  days: number,
  refreshKey: number = 0,
  currentPrice?: number,
): IGoldHistoryPoint[] {
  const basePrice = GOLD_BASE[index]?.basePrice ?? 3713.65;
  const seed = index * 100 + refreshKey * 13;
  const rand = seededRandom(seed);

  const points: IGoldHistoryPoint[] = [];
  let price = basePrice * (1 - 0.015 + rand() * 0.008);

  const today = new Date();
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(today);
    d.setDate(today.getDate() - i);
    const dayChange = (rand() - 0.48) * 0.008;
    price = price * (1 + dayChange);
    const decimals = basePrice > 1000 ? 2 : 2;
    points.push({
      date: formatDate(d),
      price: +price.toFixed(decimals),
    });
  }

  if (currentPrice !== undefined && Number.isFinite(currentPrice) && price !== 0) {
    const scale = currentPrice / price;
    for (const point of points) {
      point.price = +(point.price * scale).toFixed(2);
    }
  }

  return points;
}

export const MOCK_GOLD_PRICES: IGoldPrice[] = [
  {
    id: '1',
    name: '国际现货黄金',
    unit: '美元/盎司',
    price: 3713.65,
    change: 12.35,
    changePercent: 0.33,
    high: 3722.1,
    low: 3700.2,
    open: 3701.3,
    updateTime: '2026-12-15 14:30:00',
  },
  {
    id: '2',
    name: '人民币计价金价',
    unit: '元/克',
    price: 800.06,
    change: -2.15,
    changePercent: -0.27,
    high: 804.8,
    low: 796.3,
    open: 802.4,
    updateTime: '2026-12-15 14:30:00',
  },
  {
    id: '3',
    name: '黄金T+D',
    unit: '元/克',
    price: 804.86,
    change: 3.6,
    changePercent: 0.45,
    high: 808.0,
    low: 800.5,
    open: 801.2,
    updateTime: '2026-12-15 14:30:00',
  },
  {
    id: '4',
    name: '纸黄金',
    unit: '元/克',
    price: 798.46,
    change: -1.85,
    changePercent: -0.23,
    high: 803.0,
    low: 795.5,
    open: 800.3,
    updateTime: '2026-12-15 14:30:00',
  },
];
