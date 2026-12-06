/**
 * 天气配置抽离模块
 * 所有与外部天气数据源相关的配置统一管理，保证安全性与可维护性。
 */
export interface WeatherConfig {
  /** 数据源类型：real（默认，真实 API）或 mock（模拟数据） */
  source: 'mock' | 'real';
  /** 真实天气 API 基础地址（仅 source=real 时使用） */
  apiUrl: string;
  /** 定时自动刷新间隔（分钟） */
  refreshIntervalMinutes: number;
}

function readEnv(key: string, defaultValue: string): string {
  try {
    // Vite 提供的 import.meta.env 在构建时被内联
    const env = (import.meta as { env?: Record<string, string | undefined> }).env;
    return (env?.[key] as string | undefined) ?? defaultValue;
  } catch {
    return defaultValue;
  }
}

/**
 * 从环境变量读取天气配置：
 * - Open-Meteo 无需 API Key
 * - 默认使用真实数据，真实请求失败时由服务层降级为 mock
 */
export function getWeatherConfig(): WeatherConfig {
  const sourceRaw = readEnv('VITE_WEATHER_SOURCE', 'real');
  const source = sourceRaw === 'real' ? 'real' : 'mock';

  const apiUrl = readEnv('VITE_WEATHER_API_URL', '');
  const intervalRaw = readEnv('VITE_WEATHER_REFRESH_INTERVAL_MINUTES', '30');
  const refreshIntervalMinutes = parseInt(intervalRaw, 10) || 30;

  return {
    source,
    apiUrl,
    refreshIntervalMinutes,
  };
}

/** 当前天气模块的配置单例 */
export const weatherConfig = getWeatherConfig();
