/**
 * 天气数据服务层
 * 默认使用真实数据（Open-Meteo 免费 API，无需 Key）；
 * 只有真实请求失败时才回退到 mock 作为兜底。
 */
import { generateMockWeather, type IWeather, type IWeatherForecast } from '@/data/weather';
import { getWeatherConfig } from '@/config/weather';
import { withTimeout } from '@/lib/fetch-timeout';

export interface WeatherServiceResponse {
  weather: IWeather;
  forecast: IWeatherForecast[];
  source: 'mock' | 'real';
  fetchedAt: Date;
}

// 城市 → 经纬度映射（内置常用城市，用于真实 API 调用）
const CITY_COORDS: Record<string, { lat: number; lon: number }> = {
  北京: { lat: 39.9042, lon: 116.4074 },
  上海: { lat: 31.2304, lon: 121.4737 },
  广州: { lat: 23.1291, lon: 113.2644 },
  深圳: { lat: 22.5431, lon: 114.0579 },
  杭州: { lat: 30.2741, lon: 120.1551 },
  成都: { lat: 30.5728, lon: 104.0668 },
};

/** 根据城市名获取内置经纬度（真实 API 需要） */
function getCityCoords(city: string): { lat: number; lon: number } | null {
  return CITY_COORDS[city] ?? null;
}

const GEOCODING_CACHE = new Map<string, { lat: number; lon: number }>();

/** 内置城市之外的名称走 Open-Meteo 地理编码（免费无 Key），结果按城市名缓存 */
async function geocodeCity(
  city: string,
  signal?: AbortSignal,
): Promise<{ lat: number; lon: number } | null> {
  const cached = GEOCODING_CACHE.get(city);
  if (cached) return cached;

  const url = new URL('https://geocoding-api.open-meteo.com/v1/search');
  url.searchParams.set('name', city);
  url.searchParams.set('count', '8');
  url.searchParams.set('language', 'zh');
  url.searchParams.set('format', 'json');

  const res = await fetch(url.toString(), { signal: withTimeout(signal) });
  if (!res.ok) {
    throw new Error(`Open-Meteo 地理编码请求失败: ${res.status} ${res.statusText}`);
  }
  const payload = (await res.json()) as {
    results?: Array<{ latitude?: unknown; longitude?: unknown; country_code?: unknown }>;
  };
  const results = Array.isArray(payload.results) ? payload.results : [];
  // 中文城市名优先匹配中国境内结果，降低重名城市误匹配；其他语言仍取首个结果
  const preferChina = /[\u4e00-\u9fff]/.test(city);
  const first = (preferChina ? results.find((r) => r.country_code === 'CN') : undefined) ?? results[0];
  const lat = typeof first?.latitude === 'number' && Number.isFinite(first.latitude)
    ? first.latitude
    : null;
  const lon = typeof first?.longitude === 'number' && Number.isFinite(first.longitude)
    ? first.longitude
    : null;
  if (lat === null || lon === null) return null;
  const coords = { lat, lon };
  GEOCODING_CACHE.set(city, coords);
  return coords;
}

/** WMO 天气代码 → 中文描述映射 */
const WMO_MAP: Record<number, string> = {
  0: '晴',
  1: '晴',
  2: '多云',
  3: '阴',
  45: '雾',
  48: '雾',
  51: '小雨',
  53: '中雨',
  55: '大雨',
  56: '小雨',
  57: '小雨',
  61: '小雨',
  63: '中雨',
  65: '大雨',
  66: '中雨',
  67: '大雨',
  71: '雪',
  73: '雪',
  75: '雪',
  77: '雪',
  80: '阵雨',
  81: '阵雨',
  82: '大雨',
  85: '雪',
  86: '雪',
  95: '雷阵雨',
  96: '雷阵雨',
  99: '雷阵雨',
};

function wmoToCondition(code: number): IWeather['condition'] {
  return (WMO_MAP[code] ?? '多云') as IWeather['condition'];
}

interface OpenMeteoCurrent {
  time?: string;
  temperature_2m?: number;
  relative_humidity_2m?: number;
  apparent_temperature?: number;
  weather_code?: number;
  wind_speed_10m?: number;
  wind_direction_10m?: number;
}

export interface OpenMeteoWeatherPayload {
  current?: OpenMeteoCurrent;
  daily?: {
    time?: string[];
    weather_code?: number[];
    temperature_2m_max?: number[];
    temperature_2m_min?: number[];
    precipitation_probability_max?: Array<number | null>;
  };
}

const WIND_DIRECTIONS = ['北风', '东北风', '东风', '东南风', '南风', '西南风', '西风', '西北风'];
const DAYS_OF_WEEK = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

function toFiniteNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function requireNumber(value: unknown, field: string): number {
  const parsed = toFiniteNumber(value);
  if (parsed === null) {
    throw new Error(`Open-Meteo 响应缺少有效字段: ${field}`);
  }
  return parsed;
}

function degreesToWindDirection(degrees: number): string {
  const normalized = ((degrees % 360) + 360) % 360;
  return WIND_DIRECTIONS[Math.round(normalized / 45) % WIND_DIRECTIONS.length];
}

function getAqiLevel(aqi: number): string {
  if (aqi <= 50) return '优';
  if (aqi <= 100) return '良';
  if (aqi <= 150) return '轻度污染';
  if (aqi <= 200) return '中度污染';
  if (aqi <= 300) return '重度污染';
  return '严重污染';
}

function getDayOfWeek(date: string): string {
  const parsed = new Date(`${date}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) {
    throw new Error(`Open-Meteo 预报日期无效: ${date}`);
  }
  return DAYS_OF_WEEK[parsed.getUTCDay()];
}

function isAbortError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'name' in error &&
    error.name === 'AbortError'
  );
}

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    const error = new Error('天气请求已取消');
    error.name = 'AbortError';
    throw error;
  }
}

/** 将 Open-Meteo 原始响应解析为页面使用的真实数据，不生成任何随机值。 */
export function parseRealWeatherResponse(
  city: string,
  payload: OpenMeteoWeatherPayload,
  aqi: number | null,
  fetchedAt: Date = new Date(),
): WeatherServiceResponse {
  const current = payload.current;
  if (!current) {
    throw new Error('Open-Meteo 响应缺少 current 数据');
  }

  const temperature = requireNumber(current.temperature_2m, 'current.temperature_2m');
  const humidity = requireNumber(current.relative_humidity_2m, 'current.relative_humidity_2m');
  const feelsLike = requireNumber(current.apparent_temperature, 'current.apparent_temperature');
  const weatherCode = requireNumber(current.weather_code, 'current.weather_code');
  const windSpeed = requireNumber(current.wind_speed_10m, 'current.wind_speed_10m');
  const windDegrees = requireNumber(current.wind_direction_10m, 'current.wind_direction_10m');
  const currentTime = typeof current.time === 'string' ? current.time : fetchedAt.toISOString();
  const normalizedAqi = toFiniteNumber(aqi);

  const weather: IWeather = {
    id: `${city}-${currentTime}`,
    city,
    temperature,
    condition: wmoToCondition(weatherCode),
    humidity,
    windSpeed,
    windDirection: degreesToWindDirection(windDegrees),
    feelsLike,
    aqi: normalizedAqi,
    aqiLevel: normalizedAqi === null ? null : getAqiLevel(normalizedAqi),
    updateTime: currentTime.replace('T', ' ').slice(0, 19),
  };

  const daily = payload.daily ?? {};
  const dates = Array.isArray(daily.time) ? daily.time : [];
  const dailyCodes = Array.isArray(daily.weather_code) ? daily.weather_code : [];
  const dailyHigh = Array.isArray(daily.temperature_2m_max) ? daily.temperature_2m_max : [];
  const dailyLow = Array.isArray(daily.temperature_2m_min) ? daily.temperature_2m_min : [];
  const precipProbabilities = Array.isArray(daily.precipitation_probability_max)
    ? daily.precipitation_probability_max
    : [];
  const forecast: IWeatherForecast[] = [];

  for (let i = 0; i < Math.min(5, dates.length); i++) {
    const date = dates[i];
    if (typeof date !== 'string') {
      throw new Error(`Open-Meteo 预报日期无效: ${String(date)}`);
    }

    forecast.push({
      date,
      dayOfWeek: getDayOfWeek(date),
      condition: wmoToCondition(requireNumber(dailyCodes[i], `daily.weather_code[${i}]`)),
      high: requireNumber(dailyHigh[i], `daily.temperature_2m_max[${i}]`),
      low: requireNumber(dailyLow[i], `daily.temperature_2m_min[${i}]`),
      precipProbability: toFiniteNumber(precipProbabilities[i]),
    });
  }

  return {
    weather,
    forecast,
    source: 'real',
    fetchedAt,
  };
}

async function fetchAirQuality(
  coords: { lat: number; lon: number },
  signal?: AbortSignal,
): Promise<number | null> {
  try {
    throwIfAborted(signal);
    const url = new URL('https://air-quality-api.open-meteo.com/v1/air-quality');
    url.searchParams.set('latitude', String(coords.lat));
    url.searchParams.set('longitude', String(coords.lon));
    url.searchParams.set('current', 'us_aqi');
    url.searchParams.set('timezone', 'auto');

    const res = await fetch(url.toString(), { signal: withTimeout(signal) });
    if (!res.ok) {
      throw new Error(`Open-Meteo Air Quality 请求失败: ${res.status} ${res.statusText}`);
    }

    const data = (await res.json()) as { current?: { us_aqi?: unknown } };
    return toFiniteNumber(data.current?.us_aqi);
  } catch (error) {
    if (signal?.aborted || isAbortError(error)) {
      throw error;
    }
    console.warn('[WeatherService] 空气质量获取失败，AQI 将为空', error);
    return null;
  }
}

/**
 * 真实天气数据获取（Open-Meteo 免费 API，无需 Key）
 * 调用失败时抛出异常，由上层捕获后回退 mock；主动取消不会降级。
 */
export async function fetchRealWeather(
  city: string,
  signal?: AbortSignal,
): Promise<WeatherServiceResponse> {
  throwIfAborted(signal);
  let coords = getCityCoords(city);
  if (!coords) {
    coords = await geocodeCity(city, signal);
    throwIfAborted(signal);
  }
  if (!coords) {
    throw new Error(`未找到城市 ${city} 的坐标，无法获取真实天气`);
  }

  const cfg = getWeatherConfig();
  const baseUrl = cfg.apiUrl.trim() || 'https://api.open-meteo.com/v1/forecast';
  const url = new URL(baseUrl);
  url.searchParams.set('latitude', String(coords.lat));
  url.searchParams.set('longitude', String(coords.lon));
  url.searchParams.set(
    'current',
    'temperature_2m,relative_humidity_2m,apparent_temperature,weather_code,wind_speed_10m,wind_direction_10m',
  );
  url.searchParams.set(
    'daily',
    'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max',
  );
  url.searchParams.set('timezone', 'auto');
  url.searchParams.set('forecast_days', '5');

  // 天气与 AQI 互不依赖，并行请求，避免 AQI 慢/超时把整张天气卡拖到十几秒
  const fetchWeatherPayload = async (): Promise<OpenMeteoWeatherPayload> => {
    const res = await fetch(url.toString(), { signal: withTimeout(signal) });
    if (!res.ok) {
      throw new Error(`Open-Meteo 请求失败: ${res.status} ${res.statusText}`);
    }
    return (await res.json()) as OpenMeteoWeatherPayload;
  };
  const [payload, aqi] = await Promise.all([
    fetchWeatherPayload(),
    fetchAirQuality(coords, signal),
  ]);
  throwIfAborted(signal);
  return parseRealWeatherResponse(city, payload, aqi);
}

/** 统一获取天气数据接口：尊重 source 配置，仅真实请求失败时回退 mock。 */
export async function getWeatherData(
  city: string,
  refreshKey: number = 0,
  signal?: AbortSignal,
): Promise<WeatherServiceResponse> {
  throwIfAborted(signal);
  const cfg = getWeatherConfig();

  if (cfg.source === 'mock') {
    return {
      ...generateMockWeather(city, refreshKey),
      source: 'mock',
      fetchedAt: new Date(),
    };
  }

  try {
    return await fetchRealWeather(city, signal);
  } catch (error) {
    if (signal?.aborted || isAbortError(error)) {
      throw error;
    }
    console.warn('[WeatherService] 真实天气获取失败，回退到 mock', error);
    return {
      ...generateMockWeather(city, refreshKey),
      source: 'mock',
      fetchedAt: new Date(),
    };
  }
}

/** 导出数据类型供页面使用 */
export type { IWeather, IWeatherForecast };
