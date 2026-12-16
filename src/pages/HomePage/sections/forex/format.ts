export function formatDateTime(date: Date): string {
  const pad = (n: number) => n.toString().padStart(2, '0');
  return `${date.getFullYear()}/${pad(date.getMonth() + 1)}/${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** 按显示精度取符号，避免 0.0001% 舍入成「+0.00%」（契约：0 不带符号） */
export function signedPrefix(value: number, decimals: number): string {
  const rounded = +value.toFixed(decimals);
  return rounded > 0 ? '+' : rounded < 0 ? '-' : '';
}

/** 盈亏统一格式化：0 不带符号，正数带 +，负数保留 - */
export function formatSignedUsd(value: number, decimals = 2): string {
  return `${signedPrefix(value, decimals)}$${Math.abs(value).toFixed(decimals)}`;
}

/** 盈亏统一配色：涨红跌绿，0 走中性灰 */
export function pnlTone(value: number): string {
  if (value > 0) return 'text-rose-300';
  if (value < 0) return 'text-emerald-300';
  return 'text-muted-foreground';
}

/** 百分比盈亏：0 不带符号 */
export function formatSignedPct(value: number, decimals = 2): string {
  const sign = signedPrefix(value, decimals);
  return `${sign}${Math.abs(value).toFixed(decimals)}%`;
}