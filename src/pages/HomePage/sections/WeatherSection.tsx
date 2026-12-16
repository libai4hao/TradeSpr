import { useState, useMemo, useEffect, useCallback, useRef, useId, type FormEvent } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Search,
  Sun,
  Cloud,
  CloudRain,
  CloudLightning,
  Snowflake,
  CloudFog,
  Droplets,
  Wind,
  Thermometer,
  MapPin,
  RefreshCw,
  Calendar,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import AnimatedNumber from '@/components/AnimatedNumber';
import { WeatherSkeleton } from '@/components/Skeleton';
import {
  getWeatherData,
  type IWeather,
  type IWeatherForecast,
  type WeatherServiceResponse,
} from '@/services/weather';
import { getWeatherConfig } from '@/config/weather';
const WEATHER_ICONS: Record<IWeather['condition'], typeof Sun> = {
  晴: Sun,
  多云: Cloud,
  阴: Cloud,
  小雨: CloudRain,
  中雨: CloudRain,
  大雨: CloudRain,
  阵雨: CloudRain,
  雷阵雨: CloudLightning,
  雪: Snowflake,
  雾: CloudFog,
};

/** 天气情绪化顶层光效：晴=暖阳金、雨=雾蓝、雪=冰晶白、雾=灰蓝 */
const WEATHER_TONES: Record<IWeather['condition'], string> = {
  晴: 'from-amber-300/30 via-amber-200/10 to-transparent',
  多云: 'from-sky-300/25 via-slate-200/10 to-transparent',
  阴: 'from-slate-300/30 via-slate-200/10 to-transparent',
  小雨: 'from-sky-400/25 via-cyan-300/10 to-transparent',
  中雨: 'from-sky-500/25 via-cyan-400/10 to-transparent',
  大雨: 'from-sky-600/30 via-blue-400/10 to-transparent',
  阵雨: 'from-sky-400/25 via-cyan-300/10 to-transparent',
  雷阵雨: 'from-indigo-400/30 via-sky-400/10 to-transparent',
  雪: 'from-slate-200/50 via-white/25 to-transparent',
  雾: 'from-slate-300/35 via-slate-200/10 to-transparent',
};

const HOT_CITIES = ['北京', '上海', '广州', '深圳', '杭州', '成都'];

const AQI_COLORS: Record<string, string> = {
  优: 'text-emerald-600 bg-emerald-500/10 border-emerald-200',
  良: 'text-lime-600 bg-lime-500/10 border-lime-200',
  轻度污染: 'text-yellow-600 bg-yellow-500/10 border-yellow-200',
  中度污染: 'text-orange-600 bg-orange-500/10 border-orange-200',
  重度污染: 'text-rose-600 bg-rose-500/10 border-rose-200',
  严重污染: 'text-purple-600 bg-purple-500/10 border-purple-200',
};

interface WeatherSectionProps {
  onRefresh?: () => void;
  city?: string;
  onCityChange?: (city: string) => void;
  onWeatherDataChange?: (data: WeatherServiceResponse | null) => void;
  defaultExpanded?: boolean;
  onLocate?: () => void;
  locating?: boolean;
  isLocated?: boolean;
}

export default function WeatherSection({
  onRefresh,
  city,
  onCityChange,
  onWeatherDataChange,
  defaultExpanded = false,
  onLocate,
  locating = false,
  isLocated = false,
}: WeatherSectionProps) {
  const [keyword, setKeyword] = useState('');
  const [internalCity, setInternalCity] = useState('上海');
  const [refreshKey, setRefreshKey] = useState(0);
  const [loading, setLoading] = useState(true);
  const [expanded, setExpanded] = useState(defaultExpanded);
  const [weatherData, setWeatherData] = useState<WeatherServiceResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const requestIdRef = useRef(0);
  const abortControllerRef = useRef<AbortController | null>(null);
  const searchId = useId();
  const detailsId = useId();

  const activeCity = city ?? internalCity;
  const lastCityRef = useRef(activeCity);

  const loadWeather = useCallback(async (
    targetCity: string,
    key: number,
    requestId: number,
    controller: AbortController,
  ) => {
    setLoading(true);
    setError(null);
    const isCurrentRequest = () =>
      requestId === requestIdRef.current && !controller.signal.aborted;

    try {
      const data = await getWeatherData(targetCity, key, controller.signal);
      if (!isCurrentRequest()) return;
      setWeatherData(data);
      setError(null);
      onWeatherDataChange?.(data);
    } catch (error) {
      if (!isCurrentRequest()) return;
      console.error('[WeatherSection] 获取天气数据失败', error);
      setError('天气数据加载失败，请检查网络后重试');
    } finally {
      if (isCurrentRequest()) setLoading(false);
    }
  }, [onWeatherDataChange]);

  // 每次初始化、切换城市或刷新都取消旧请求，仅最新请求允许更新状态。
  useEffect(() => {
    const requestId = ++requestIdRef.current;
    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    if (lastCityRef.current !== activeCity) {
      lastCityRef.current = activeCity;
      setWeatherData(null);
      onWeatherDataChange?.(null);
    }

    void loadWeather(activeCity, refreshKey, requestId, controller);
    return () => controller.abort();
  }, [activeCity, refreshKey, loadWeather, onWeatherDataChange]);

  // 定时刷新：根据配置的间隔（默认 30 分钟）自动刷新。
  useEffect(() => {
    const cfg = getWeatherConfig();
    const intervalMs = (cfg.refreshIntervalMinutes > 0 ? cfg.refreshIntervalMinutes : 30) * 60 * 1000;
    const timer = window.setInterval(() => {
      requestIdRef.current += 1;
      abortControllerRef.current?.abort();
      setLoading(true);
      setRefreshKey((k) => k + 1);
      onRefresh?.();
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [onRefresh]);

  const handleCityChange = useCallback((newCity: string) => {
    requestIdRef.current += 1;
    abortControllerRef.current?.abort();
    setWeatherData(null);
    onWeatherDataChange?.(null);
    setLoading(true);
    setInternalCity(newCity);
    onCityChange?.(newCity);
    setRefreshKey((k) => k + 1);
    setExpanded(true);
  }, [onCityChange, onWeatherDataChange]);

  const handleSearch = useCallback((e: FormEvent) => {
    e.preventDefault();
    const cityName = keyword.trim();
    if (cityName) {
      handleCityChange(cityName);
      setKeyword('');
    }
  }, [keyword, handleCityChange]);

  const handleRefresh = useCallback(() => {
    requestIdRef.current += 1;
    abortControllerRef.current?.abort();
    setLoading(true);
    setRefreshKey((k) => k + 1);
    onRefresh?.();
  }, [onRefresh]);

  const handleToggle = useCallback(() => {
    setExpanded((e) => !e);
  }, []);

  const hasCurrentCityData = weatherData?.weather.city === activeCity;
  const weather = hasCurrentCityData ? weatherData.weather : null;
  const forecast = hasCurrentCityData ? weatherData.forecast : [];
  const source = hasCurrentCityData ? weatherData.source : 'mock';
  const fetchedAt = hasCurrentCityData ? weatherData.fetchedAt : null;
  const configSource = getWeatherConfig().source;

  // 当数据未就绪时显示骨架屏
  const WeatherIcon = weather ? (WEATHER_ICONS[weather.condition] ?? Sun) : Sun;
  const aqiColor = weather?.aqiLevel
    ? (AQI_COLORS[weather.aqiLevel] ?? AQI_COLORS['良'])
    : 'text-muted-foreground bg-muted/40 border-border';

  const weatherSummary = useMemo(() => {
    if (!weather) return '';
    const { condition, temperature, feelsLike, aqiLevel } = weather;
    let tip = `${condition}，${temperature}°C`;
    if (feelsLike !== null) {
      const feelDiff = Math.abs(feelsLike - temperature);
      if (feelDiff >= 3) {
        tip += feelsLike > temperature ? '，体感偏热' : '，体感偏冷';
      }
    }
    if (aqiLevel === '重度污染' || aqiLevel === '严重污染') {
      tip += '，空气较差';
    } else if (aqiLevel === '优' || aqiLevel === '良') {
      tip += '，空气不错';
    }
    return tip;
  }, [weather]);

  const weatherTone = weather
    ? WEATHER_TONES[weather.condition]
    : 'from-primary/10 via-transparent to-transparent';

  return (
    <motion.section
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
    >
      <Card className="relative overflow-hidden border-border/60 bg-card/80 shadow-[0_18px_40px_-30px_rgba(24,39,75,0.35)] ring-1 ring-inset ring-white/60 backdrop-blur-sm">
        {/* 天气情绪光：随 condition 变化的顶层折射光带 */}
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute inset-x-0 top-0 h-28 bg-gradient-to-br ${weatherTone}`}
        />
        {/* 紧凑模式：操作按钮彼此独立，避免嵌套交互元素 */}
        <div>
          <CardHeader className="relative flex flex-row items-center justify-between py-3 px-4 md:px-5">
            <div className="flex items-center gap-3 md:gap-4">
              <div className="size-10 md:size-11 rounded-lg bg-gradient-to-br from-primary/15 to-warning/15 text-primary flex items-center justify-center">
                <WeatherIcon className="size-5 md:size-6" strokeWidth={1.5} />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <MapPin className="size-3.5 text-muted-foreground shrink-0" />
                  <span className="text-sm font-semibold truncate">
                    {weather?.city ?? activeCity}
                  </span>
                  {isLocated && (
                    <Badge variant="outline" className="text-[10px] h-4 px-1.5 bg-emerald-500/10 text-emerald-600 border-emerald-200 shrink-0">
                      已定位
                    </Badge>
                  )}
                  {/* 数据源标识 */}
                  <Badge variant="outline" className="text-[10px] h-4 px-1.5 bg-muted/40 text-muted-foreground border-muted shrink-0">
                    {loading && !weather ? '加载中' : source === 'real' ? '真实' : '模拟'}
                  </Badge>
                </div>
                <div className="flex items-baseline gap-2 mt-0.5">
                  {loading ? (
                    <div className="h-7 w-16 bg-accent/50 rounded animate-pulse" />
                  ) : weather ? (
                    <AnimatedNumber
                      value={weather.temperature}
                      decimals={0}
                      className="text-3xl md:text-4xl font-bold tracking-tight"
                    />
                  ) : (
                    <span className="text-2xl md:text-3xl font-bold tracking-tight">--</span>
                  )}
                  <span className="text-base text-muted-foreground">°C</span>
                  {!loading && weather && (
                    <Badge
                      variant="outline"
                      className="text-[10px] h-4 px-1.5 bg-primary/10 text-primary border-primary/20"
                    >
                      {weather.condition}
                    </Badge>
                  )}
                </div>
                {!loading && weather && (
                  <p className="text-xs text-muted-foreground mt-0.5 truncate max-w-xs">
                    {weatherSummary}
                  </p>
                )}
                {!loading && error && !weather && (
                  <p className="text-xs text-destructive mt-0.5">天气数据加载失败，请展开后重试</p>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2">
              {onLocate && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={onLocate}
                  disabled={locating}
                  className="text-xs h-8 hidden sm:flex"
                >
                  <MapPin className="size-3.5 mr-1" />
                  {locating ? '定位中...' : '定位'}
                </Button>
              )}
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={handleRefresh}
                aria-label="刷新天气"
                aria-busy={loading}
                className="size-8"
              >
                <RefreshCw className={`size-4 ${loading ? 'animate-spin' : ''}`} />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={handleToggle}
                aria-label={expanded ? '收起天气详情' : '展开天气详情'}
                aria-expanded={expanded}
                aria-controls={detailsId}
                className="size-8"
              >
                {expanded ? (
                  <ChevronUp className="size-5" />
                ) : (
                  <ChevronDown className="size-5" />
                )}
              </Button>
            </div>
          </CardHeader>
        </div>

        {/* 展开详情 */}
        <AnimatePresence initial={false}>
          {expanded && (
            <motion.div
              id={detailsId}
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
              className="overflow-hidden"
            >
              <CardContent className="relative space-y-4 pt-0">
                <AnimatePresence mode="wait">
                  {loading ? (
                    <motion.div
                      key="skeleton"
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                    >
                      <WeatherSkeleton />
                    </motion.div>
                  ) : (
                    <motion.div
                      key="content"
                      initial={{ opacity: 0, y: 4 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0 }}
                      transition={{ duration: 0.3 }}
                      className="space-y-4"
                    >
                      {/* 错误态 / 降级提示：真实源失败时明确告知并可一键重试 */}
                      {error && !weather && (
                        <div
                          role="alert"
                          className="flex items-center justify-between gap-3 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2.5 text-xs text-destructive"
                        >
                          <span>{error}</span>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={handleRefresh}
                            className="h-7 shrink-0 text-xs"
                          >
                            重试
                          </Button>
                        </div>
                      )}
                      {weather && source === 'mock' && configSource === 'real' && (
                        <div
                          role="status"
                          className="flex items-center justify-between gap-3 rounded-lg border border-amber-500/30 bg-amber-500/5 px-3 py-2 text-xs text-amber-700"
                        >
                          <span>真实天气数据源暂不可用（或请求超时），已回退为模拟数据</span>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={handleRefresh}
                            className="h-7 shrink-0 text-xs"
                          >
                            重试
                          </Button>
                        </div>
                      )}

                      {/* 搜索框 + 热门城市 */}
                      <div className="space-y-3">
                        <form onSubmit={handleSearch} className="relative">
                          <label htmlFor={searchId} className="sr-only">
                            城市名称
                          </label>
                          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                          <Input
                            id={searchId}
                            type="search"
                            value={keyword}
                            onChange={(e) => setKeyword(e.target.value)}
                            placeholder="输入城市名称查询天气..."
                            className="bg-background pl-9 h-10"
                          />
                        </form>
                        <div className="flex flex-wrap gap-2">
                          {HOT_CITIES.map((c) => (
                            <Button
                              key={c}
                              type="button"
                              variant={activeCity === c ? 'default' : 'outline'}
                              size="sm"
                              onClick={() => handleCityChange(c)}
                              aria-pressed={activeCity === c}
                              className="h-6 rounded-full px-2.5 text-xs"
                            >
                              {c}
                            </Button>
                          ))}
                        </div>
                      </div>

                      {/* 详细指标网格 */}
                      {weather && (
                        <>
                          <div className="grid grid-cols-2 md:grid-cols-5 gap-2.5">
                            {[
                              { icon: Droplets, label: '湿度', value: `${weather.humidity}%` },
                              { icon: Wind, label: '风速', value: `${weather.windSpeed} km/h` },
                              { icon: Thermometer, label: '体感', value: weather.feelsLike === null ? '--' : `${weather.feelsLike}°C` },
                              { icon: Wind, label: '风向', value: weather.windDirection },
                            ].map((item) => {
                              const Icon = item.icon;
                              return (
                                <div
                                  key={item.label}
                                  className="rounded-lg bg-muted/30 p-2.5 border border-border/20"
                                >
                                  <div className="flex items-center gap-1 text-muted-foreground mb-0.5">
                                    <Icon className="size-3" />
                                    <span className="text-[11px]">{item.label}</span>
                                  </div>
                                  <div className="text-sm font-semibold tabular-nums">
                                    {item.value}
                                  </div>
                                </div>
                              );
                            })}
                            {/* 空气质量 */}
                            <div className="rounded-lg bg-muted/30 p-2.5 border border-border/20">
                              <div className="flex items-center gap-1 text-muted-foreground mb-0.5">
                                <Wind className="size-3" />
                                <span className="text-[11px]">空气质量</span>
                              </div>
                              <div className="flex items-center gap-1">
                                <span className="text-sm font-semibold tabular-nums">
                                  {weather.aqi ?? '--'}
                                </span>
                                {weather.aqiLevel ? (
                                  <Badge
                                    variant="outline"
                                    className={`text-[10px] px-1.5 py-0 ${aqiColor}`}
                                  >
                                    {weather.aqiLevel}
                                  </Badge>
                                ) : (
                                  <span className="text-[10px] text-muted-foreground">暂无</span>
                                )}
                              </div>
                            </div>
                          </div>

                          {/* 未来 5 天预报 */}
                          <div>
                            <div className="flex items-center gap-1.5 text-sm font-medium mb-2">
                              <Calendar className="size-4 text-muted-foreground" />
                              <span>5 日预报</span>
                            </div>
                            <div className="grid grid-cols-5 gap-2">
                              {forecast.map((day, i) => (
                                <ForecastDay key={`${day.date}-${i}`} day={day} index={i} />
                              ))}
                            </div>
                          </div>
                        </>
                      )}

                      <div className="text-[11px] text-muted-foreground text-right flex items-center justify-between">
                        <span>数据源: {source === 'real' ? '公开天气API' : '模拟数据'}</span>
                        <span>
                          更新于 {weather?.updateTime ?? '--'}
                          {fetchedAt && (
                            <span className="ml-1">
                              (获取: {fetchedAt.toLocaleString('zh-CN')})
                            </span>
                          )}
                        </span>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </CardContent>
            </motion.div>
          )}
        </AnimatePresence>

        {/* 移动端定位按钮（紧凑模式下在底部显示） */}
        {onLocate && !expanded && (
          <div className="sm:hidden px-4 pb-3">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={onLocate}
              disabled={locating}
              className="w-full text-xs h-8 text-muted-foreground hover:text-foreground"
            >
              <MapPin className="size-3.5 mr-1.5" />
              {locating ? '正在定位当前城市...' : isLocated ? '重新定位当前城市' : '定位当前城市'}
            </Button>
          </div>
        )}
      </Card>
    </motion.section>
  );
}

function ForecastDay({ day, index }: { day: IWeatherForecast; index: number }) {
  const Icon = WEATHER_ICONS[day.condition] ?? Sun;
  const isRainy = ['小雨', '中雨', '大雨', '阵雨', '雷阵雨'].includes(day.condition);

  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true }}
      transition={{ duration: 0.3, delay: index * 0.04 }}
      className="flex flex-col items-center gap-1 p-2 rounded-lg bg-muted/20 border border-border/15"
    >
      <span className="text-[11px] font-medium">{day.dayOfWeek}</span>
      <Icon className="size-4 text-primary" strokeWidth={1.5} />
      <div className="flex items-center gap-0.5 text-[11px] tabular-nums">
        <span className="font-semibold">{Math.round(day.high)}°</span>
        <span className="text-muted-foreground">/</span>
        <span className="text-muted-foreground">{Math.round(day.low)}°</span>
      </div>
      <div className={`text-[10px] flex items-center gap-0.5 ${isRainy ? 'text-blue-500' : 'text-muted-foreground'}`}>
        <Droplets className="size-2.5" />
        {day.precipProbability === null ? '--' : `${day.precipProbability}%`}
      </div>
    </motion.div>
  );
}
