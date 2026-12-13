/**
 * 汇率 / 黄金行情配置抽离模块
 * 与天气配置同模式：数据源类型 + 定时刷新间隔，全部免费无 Key API。
 */
export interface MarketConfig {
  /** 数据源类型：real（默认，真实 API）或 mock（模拟数据） */
  source: 'mock' | 'real';
  /** 定时自动刷新间隔（分钟） */
  refreshIntervalMinutes: number;
}

function readEnv(key: string, defaultValue: string): string {
  try {
    const env = (import.meta as { env?: Record<string, string | undefined> }).env;
    return (env?.[key] as string | undefined) ?? defaultValue;
  } catch {
    return defaultValue;
  }
}

export function getMarketConfig(): MarketConfig {
  const sourceRaw = readEnv('VITE_MARKET_SOURCE', 'real');
  const source = sourceRaw === 'real' ? 'real' : 'mock';

  const intervalRaw = readEnv('VITE_MARKET_REFRESH_INTERVAL_MINUTES', '10');
  const refreshIntervalMinutes = parseInt(intervalRaw, 10) || 10;

  return { source, refreshIntervalMinutes };
}
