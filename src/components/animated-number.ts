/** 按指定小数位格式化；绝对值小于当前精度半个单位时归零，避免出现 "-0" / "-0.00" */
export function formatAnimatedValue(current: number, decimals: number): string {
  const threshold = 0.5 * 10 ** -decimals;
  const normalized = Math.abs(current) < threshold ? 0 : current;
  return normalized.toLocaleString('zh-CN', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}