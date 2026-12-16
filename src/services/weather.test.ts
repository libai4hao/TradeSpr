import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getWeatherConfig } from '@/config/weather';
import {
  getWeatherData,
  parseRealWeatherResponse,
  type OpenMeteoWeatherPayload,
} from './weather';

vi.mock('@/config/weather', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/config/weather')>();
  return {
    ...actual,
    getWeatherConfig: vi.fn(actual.getWeatherConfig),
  };
});

const weatherPayload: OpenMeteoWeatherPayload = {
  current: {
    time: '2025-01-06T08:30',
    temperature_2m: 18.6,
    relative_humidity_2m: 67,
    apparent_temperature: 17.2,
    weather_code: 61,
    wind_speed_10m: 12.3,
    wind_direction_10m: 225,
  },
  daily: {
    time: ['2025-01-06', '2025-01-07', '2025-01-08', '2025-01-09', '2025-01-10'],
    weather_code: [61, 0, 2, 3, 95],
    temperature_2m_max: [20.4, 22.1, 19.8, 18.2, 21.6],
    temperature_2m_min: [11.3, 12.5, 10.9, 9.7, 11.8],
    precipitation_probability_max: [65, 0, null, 20, 100],
  },
};

const fetchedAt = new Date('2025-01-06T06:00:00Z');

describe('weather service', () => {
  beforeEach(() => {
    vi.mocked(getWeatherConfig).mockReturnValue({
      source: 'real',
      apiUrl: '',
      refreshIntervalMinutes: 30,
    });
    vi.stubGlobal('fetch', vi.fn());
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it('逐项解析真实字段，不使用随机值，并按 daily.time 生成预报', () => {
    const random = vi.spyOn(Math, 'random').mockImplementation(() => {
      throw new Error('真实天气解析不应调用 Math.random');
    });

    const result = parseRealWeatherResponse('上海', weatherPayload, 88, fetchedAt);

    expect(random).not.toHaveBeenCalled();
    expect(result.source).toBe('real');
    expect(result.fetchedAt).toBe(fetchedAt);
    expect(result.weather).toEqual({
      id: '上海-2025-01-06T08:30',
      city: '上海',
      temperature: 18.6,
      condition: '小雨',
      humidity: 67,
      windSpeed: 12.3,
      windDirection: '西南风',
      feelsLike: 17.2,
      aqi: 88,
      aqiLevel: '良',
      updateTime: '2025-01-06 08:30',
    });
    expect(result.forecast).toHaveLength(5);
    expect(result.forecast[0]).toEqual({
      date: '2025-01-06',
      dayOfWeek: '周一',
      condition: '小雨',
      high: 20.4,
      low: 11.3,
      precipProbability: 65,
    });
    expect(result.forecast[2].date).toBe('2025-01-08');
    expect(result.forecast[2].precipProbability).toBeNull();
  });

  it('AQI 缺失时保持为空，不伪造数值或等级', () => {
    const result = parseRealWeatherResponse('上海', weatherPayload, null, fetchedAt);

    expect(result.weather.aqi).toBeNull();
    expect(result.weather.aqiLevel).toBeNull();
  });

  it('WMO 天气代码映射：55/65/82 为大雨，80/81 为阵雨，56/57/66/67 为冻雨类降水', () => {
    const parseCondition = (code: number) =>
      parseRealWeatherResponse(
        '上海',
        {
          current: { ...(weatherPayload.current ?? {}), weather_code: code },
          daily: weatherPayload.daily,
        },
        null,
      ).weather.condition;

    expect(parseCondition(55)).toBe('大雨');
    expect(parseCondition(65)).toBe('大雨');
    expect(parseCondition(80)).toBe('阵雨');
    expect(parseCondition(81)).toBe('阵雨');
    expect(parseCondition(82)).toBe('大雨');
    expect(parseCondition(56)).toBe('小雨');
    expect(parseCondition(57)).toBe('小雨');
    expect(parseCondition(66)).toBe('中雨');
    expect(parseCondition(67)).toBe('大雨');
  });

  it('mock source 直接返回模拟数据且不发起 fetch', async () => {
    vi.mocked(getWeatherConfig).mockReturnValue({
      source: 'mock',
      apiUrl: '',
      refreshIntervalMinutes: 30,
    });

    const result = await getWeatherData('上海', 7);

    expect(result.source).toBe('mock');
    expect(result.weather.city).toBe('上海');
    expect(result.weather.id).toBe('上海-7');
    expect(fetch).not.toHaveBeenCalled();
  });

  it('mock 预报窗口与真实源一致：今天起连续 5 天', async () => {
    vi.mocked(getWeatherConfig).mockReturnValue({
      source: 'mock',
      apiUrl: '',
      refreshIntervalMinutes: 30,
    });
    const today = new Date();
    const pad = (n: number) => n.toString().padStart(2, '0');

    const result = await getWeatherData('上海', 0);

    expect(result.forecast).toHaveLength(5);
    expect(result.forecast[0].date).toBe(`${pad(today.getMonth() + 1)}/${pad(today.getDate())}`);
  });

  it('真实请求失败时降级为 mock（天气与 AQI 并行发起，两个请求均失败）', async () => {
    vi.mocked(fetch).mockRejectedValue(new Error('network unavailable'));
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    const result = await getWeatherData('上海', 3);

    // 天气与 AQI 并行请求：第一次 fetch 同步发起后立即发起第二个，不再串行等待 AQI
    expect(fetch).toHaveBeenCalledTimes(2);
    const urls = vi.mocked(fetch).mock.calls.map(([input]) => String(input));
    expect(urls.some((u) => u.includes('api.open-meteo.com/v1/forecast'))).toBe(true);
    expect(urls.some((u) => u.includes('air-quality-api.open-meteo.com'))).toBe(true);
    expect(result.source).toBe('mock');
    expect(result.weather.city).toBe('上海');
    expect(result.weather.id).toBe('上海-3');
  });

  it('天气与 AQI 并行发起：AQI 未返回时天气请求已同时发出', async () => {
    const fetchMock = vi.mocked(fetch);
    const requested: string[] = [];
    let releaseAqi: (() => void) | null = null;
    fetchMock.mockImplementation((input) => {
      const url = String(input);
      requested.push(url);
      if (url.includes('air-quality')) {
        return new Promise<Response>((resolve) => {
          releaseAqi = () => resolve(new Response(JSON.stringify({ current: { us_aqi: 42 } }), { status: 200 }));
        });
      }
      return Promise.resolve(new Response(JSON.stringify(weatherPayload), { status: 200 }));
    });
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    const promise = getWeatherData('上海', 0);
    // 在 AQI 尚未返回时，天气请求已经发出（串行实现下此时只有 forecast 一次请求）
    await vi.waitFor(() => expect(requested.length).toBe(2));
    expect(requested[0]).toContain('api.open-meteo.com/v1/forecast');
    expect(requested[1]).toContain('air-quality-api.open-meteo.com');
    releaseAqi!();
    const result = await promise;
    expect(result.weather.aqi).toBe(42);
  });

  it('请求真实当前与预报字段，AQI 接口失败时仅将 AQI 置空', async () => {
    const fetchMock = vi.mocked(fetch);
    fetchMock
      .mockResolvedValueOnce(new Response(JSON.stringify(weatherPayload), { status: 200 }))
      .mockResolvedValueOnce(new Response('unavailable', { status: 503, statusText: 'Unavailable' }));
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const controller = new AbortController();

    const result = await getWeatherData('上海', 0, controller.signal);

    expect(result.source).toBe('real');
    expect(result.weather.aqi).toBeNull();
    expect(result.weather.aqiLevel).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(2);

    const forecastUrl = new URL(String(fetchMock.mock.calls[0][0]));
    expect(forecastUrl.searchParams.get('current')).toBe(
      'temperature_2m,relative_humidity_2m,apparent_temperature,weather_code,wind_speed_10m,wind_direction_10m',
    );
    expect(forecastUrl.searchParams.get('daily')).toBe(
      'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max',
    );
    // 请求信号叠加了统一超时，不再是调用方 signal 本体，但仍受调用方取消控制
    const requestSignal = fetchMock.mock.calls[0][1]?.signal;
    expect(requestSignal).toBeInstanceOf(AbortSignal);
    expect(requestSignal?.aborted).toBe(false);
    controller.abort();
    expect(requestSignal?.aborted).toBe(true);

    const airQualityUrl = new URL(String(fetchMock.mock.calls[1][0]));
    expect(airQualityUrl.searchParams.get('current')).toBe('us_aqi');
  });

  it('内置城市之外的名称先走 Open-Meteo 地理编码，再用坐标请求天气', async () => {
    const fetchMock = vi.mocked(fetch);
    fetchMock
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ results: [{ latitude: 32.06, longitude: 118.79 }] }), { status: 200 }),
      )
      .mockResolvedValueOnce(new Response(JSON.stringify(weatherPayload), { status: 200 }))
      .mockResolvedValueOnce(new Response('unavailable', { status: 503, statusText: 'Unavailable' }));
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    const result = await getWeatherData('南京', 0);

    expect(result.source).toBe('real');
    expect(result.weather.city).toBe('南京');
    expect(fetchMock).toHaveBeenCalledTimes(3);

    const geocodeUrl = new URL(String(fetchMock.mock.calls[0][0]));
    expect(geocodeUrl.hostname).toBe('geocoding-api.open-meteo.com');
    expect(geocodeUrl.searchParams.get('name')).toBe('南京');

    const weatherUrl = new URL(String(fetchMock.mock.calls[1][0]));
    expect(weatherUrl.searchParams.get('latitude')).toBe('32.06');
    expect(weatherUrl.searchParams.get('longitude')).toBe('118.79');
  });

  it('已取消的请求直接抛出，不发起 fetch 也不降级 mock', async () => {
    const controller = new AbortController();
    controller.abort();

    await expect(getWeatherData('上海', 0, controller.signal)).rejects.toMatchObject({
      name: 'AbortError',
    });
    expect(fetch).not.toHaveBeenCalled();
  });
});
