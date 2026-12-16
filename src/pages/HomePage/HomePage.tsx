import { useState, useEffect, useCallback, useMemo, useRef, lazy, Suspense } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Gem,
  Sun,
  ArrowRightLeft,
  LineChart,
  Clock,
  RotateCcw,
  Rocket,
  Sparkles,
  Globe,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import WeatherSection from './sections/WeatherSection';
import WeatherAlertSection from './sections/WeatherAlertSection';
import ExchangeSection from './sections/ExchangeSection';

import type { WeatherServiceResponse } from '@/services/weather';
import { TIMELINES } from '@/data/forex-trading';
import {
  SITE_COPYRIGHT,
  SITE_NAME,
  SITE_TAGLINE,
  SITE_VERSION,
} from '@/config/site';

const GoldSection = lazy(() => import('./sections/GoldSection'));
const ForexTradingSection = lazy(() => import('./sections/ForexTradingSection'));

/** 电子屏日期：2026.12.06 */
function formatSimDate(date: Date) {
  const pad = (n: number) => n.toString().padStart(2, '0');
  return `${date.getFullYear()}.${pad(date.getMonth() + 1)}.${pad(date.getDate())}`;
}

/** 电子屏时间：22:04 */
function formatSimTime(date: Date) {
  const pad = (n: number) => n.toString().padStart(2, '0');
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** 顶栏时钟：独立组件，避免每秒重渲染整棵页面树 */
function LiveClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  return (
    <div className="text-right leading-none">
      <div className="font-mono text-sm font-semibold tabular-nums text-foreground">
        {formatSimTime(now)}
      </div>
      <div className="mt-1 text-[10px] text-muted-foreground">
        {formatSimDate(now).replace(/\./g, '/')}
      </div>
    </div>
  );
}

const CITY_COORDS: Record<string, { lat: number; lon: number }> = {
  北京: { lat: 39.9042, lon: 116.4074 },
  上海: { lat: 31.2304, lon: 121.4737 },
  广州: { lat: 23.1291, lon: 113.2644 },
  深圳: { lat: 22.5431, lon: 114.0579 },
  杭州: { lat: 30.2741, lon: 120.1551 },
  成都: { lat: 30.5728, lon: 104.0668 },
};

function findNearestCity(lat: number, lon: number): string {
  let bestCity = '上海';
  let bestDist = Infinity;
  for (const [city, coords] of Object.entries(CITY_COORDS)) {
    const dLat = lat - coords.lat;
    const dLon = lon - coords.lon;
    const dist = dLat * dLat + dLon * dLon;
    if (dist < bestDist) {
      bestDist = dist;
      bestCity = city;
    }
  }
  return bestCity;
}

const DEFAULT_CITY = '上海';

type TabId = 'weather' | 'exchange' | 'gold' | 'forex';

const TABS: { id: TabId; label: string; icon: typeof Sun }[] = [
  { id: 'weather', label: '天气', icon: Sun },
  { id: 'exchange', label: '汇率', icon: ArrowRightLeft },
  { id: 'gold', label: '黄金', icon: Gem },
  { id: 'forex', label: 'FX 模拟', icon: LineChart },
];

// 时光机：可选的历史节点（近期 + 年份级）
type TimeMachineNode = {
  id: string;
  label: string;
  group: string;
  offsetHours?: number;
  offsetDays?: number;
  /** 年份级节点：2006/2010/2012 留在当前时间线落到该年 1 月 1 日；2015/2020 落到对应虚拟时间线内 */
  targetYear?: number;
};

const TIME_MACHINE_NODES: TimeMachineNode[] = [
  { id: 'now', label: '现在', offsetHours: 0, group: '现在' },
  // { id: '1h', label: '1 小时前', offsetHours: -1, group: '近期' },
  // { id: '6h', label: '6 小时前', offsetHours: -6, group: '近期' },
  { id: '1d', label: '1 天前', offsetHours: -24, group: '近期' },
  { id: '7d', label: '7 天前', offsetHours: -168, group: '近期' },
  { id: '15d', label: '15 天前', offsetDays: -15, group: '近期' },
  { id: '1m', label: '1 个月前', offsetDays: -30, group: '近期' },
  { id: '2m', label: '2 个月前', offsetDays: -60, group: '中期' },
  { id: '3m', label: '3 个月前', offsetDays: -90, group: '中期' },
  { id: '6m', label: '半年前', offsetDays: -180, group: '中期' },
  { id: '1y', label: '1 年前', offsetDays: -365, group: '历史' },
  { id: 'y5y', label: '5 年前', offsetDays: -5 * 365, group: '历史深处' },
  { id: 'y10y', label: '10 年前', offsetDays: -10 * 365, group: '历史深处' },
  { id: 'y2020', label: '2020 年', targetYear: 2020, group: '历史深处' },
  { id: 'y2015', label: '2015 年', targetYear: 2015, group: '历史深处' },
  { id: 'y2012', label: '2012 年', targetYear: 2012, group: '历史深处' },
  { id: 'y2010', label: '2010 年', targetYear: 2010, group: '历史深处' },
  { id: 'y2006', label: '2006 年', targetYear: 2006, group: '历史深处' },
];

const SPEED_OPTIONS = [
  { value: 1, label: '1x', type: 'normal' },
  { value: 2, label: '2x', type: 'normal' },
  { value: 5, label: '5x', type: 'normal' },
  { value: 10, label: '10x', type: 'normal' },
  { value: 30, label: '30x', type: 'normal' },
  { value: 60, label: '60x', type: 'normal' },
  { value: 525600, label: '一眼一年', type: 'hyper' },
  { value: 5256000, label: '一眼万年', type: 'warp' },
];

export default function HomePage() {
  const [activeTab, setActiveTab] = useState<TabId>('forex'); // 默认首屏：FX 模拟 Tab

  // 定位相关
  const [locating, setLocating] = useState(false);
  const [locationError, setLocationError] = useState<string | null>(null);
  const [activeCity, setActiveCity] = useState(DEFAULT_CITY);
  const [isLocated, setIsLocated] = useState(false);
  const [alertDismissed, setAlertDismissed] = useState(false);
  const [weatherData, setWeatherData] = useState<WeatherServiceResponse | null>(null);

  // FX 时间加速 & 时光机
  const [simTime, setSimTime] = useState(() => new Date(Date.now() - 7 * 86400000));
  const [currentTimeMs, setCurrentTimeMs] = useState(() => Date.now());
  const [speed, setSpeed] = useState(1);
  const [isRunning, setIsRunning] = useState(false); // 初始不运行
  const [simStarted, setSimStarted] = useState(false); // 是否已开始模拟
  const [initialBalance, setInitialBalance] = useState(10000);
  const [timeMachineId, setTimeMachineId] = useState('7d');
  const [timelineId, setTimelineId] = useState('current');
  const [simStartTime, setSimStartTime] = useState<Date | null>(null);
  const [activeNewsId, setActiveNewsId] = useState<string | null>(null);
  const [isWarping, setIsWarping] = useState(false);

  // 当前时间线对象与起止时间（current 终点=now）
  const currentTimeline = useMemo(
    () => TIMELINES.find((t) => t.id === timelineId) ?? TIMELINES[0],
    [timelineId],
  );
  const { timelineStartMs, timelineEndMs, progressStartMs } = useMemo(() => {
    const start = new Date(currentTimeline.startYear, 0, 1).getTime();
    if (timelineId === 'current') {
      // 当前时间线：终点=开始模拟时的真实时间，进度按「起点 → 终点」窗口计算，
      // 否则用 2024-01-01 做基准会让进度一开跑就是 99%。
      const end = currentTimeMs;
      const startMs = simStartTime ? simStartTime.getTime() : end - 7 * 86400000;
      return {
        timelineStartMs: start,
        timelineEndMs: end,
        progressStartMs: Math.min(startMs, end),
      };
    }
    return {
      timelineStartMs: start,
      timelineEndMs: start + currentTimeline.durationDays * 86400000,
      progressStartMs: start,
    };
  }, [currentTimeline, timelineId, currentTimeMs, simStartTime]);

  const timelineProgress = useMemo(() => {
    const total = timelineEndMs - progressStartMs;
    if (total <= 0) return 0;
    return Math.min(100, Math.max(0, ((simTime.getTime() - progressStartMs) / total) * 100));
  }, [simTime, progressStartMs, timelineEndMs]);

  // 告警只使用天气区块实际上报的数据，且城市必须匹配。
  const currentWeather = weatherData?.weather.city === activeCity ? weatherData.weather : null;
  const handleWeatherDataChange = useCallback((data: WeatherServiceResponse | null) => {
    setWeatherData(data);
  }, []);

  // FX 模拟时间推进
  useEffect(() => {
    if (!isRunning || speed === 0 || !simStarted) return;
    const baseInterval = 2000;
    const tickMs = Math.max(50, baseInterval / speed);
    const simulatedDeltaMs = speed * tickMs;

    const timer = setInterval(() => {
      setSimTime((prev) => new Date(prev.getTime() + simulatedDeltaMs));
    }, tickMs);

    return () => clearInterval(timer);
  }, [isRunning, speed, simStarted]);

  // 超光速 / 一眼万年：短暂点亮流光边框（由事件触发，避免 effect 内同步 setState）
  const warpTimerRef = useRef<number | null>(null);
  const triggerWarp = useCallback(() => {
    setIsWarping(true);
    if (warpTimerRef.current) window.clearTimeout(warpTimerRef.current);
    warpTimerRef.current = window.setTimeout(() => setIsWarping(false), 900);
  }, []);

  // 定位超时定时器：卸载或重复点击时清理，避免对已卸载组件 setState
  const locateTimerRef = useRef<number | null>(null);
  const clearLocateTimer = useCallback(() => {
    if (locateTimerRef.current) {
      window.clearTimeout(locateTimerRef.current);
      locateTimerRef.current = null;
    }
  }, []);

  useEffect(
    () => () => {
      if (warpTimerRef.current) window.clearTimeout(warpTimerRef.current);
      if (locateTimerRef.current) window.clearTimeout(locateTimerRef.current);
    },
    [],
  );

  const handleSpeedSelect = useCallback((value: number) => {
    setSpeed(value);
    if (value >= 525600) triggerWarp();
  }, [triggerWarp]);

  const handleCityChange = useCallback((city: string) => {
    setWeatherData(null);
    setActiveCity(city);
    setIsLocated(false);
    setLocationError(null);
    setAlertDismissed(false);
  }, []);

  const handleLocate = useCallback(() => {
    if (!navigator.geolocation) {
      setAlertDismissed(false);
      setLocationError('您的浏览器不支持定位功能');
      return;
    }
    setLocating(true);
    setLocationError(null);
    setAlertDismissed(false);

    clearLocateTimer();
    locateTimerRef.current = window.setTimeout(() => {
      locateTimerRef.current = null;
      setLocating(false);
      setLocationError('定位超时，请稍后重试或手动选择城市。');
    }, 8000);

    navigator.geolocation.getCurrentPosition(
      (position) => {
        clearLocateTimer();
        try {
          const { latitude, longitude } = position.coords;
          const city = findNearestCity(latitude, longitude);
          setWeatherData(null);
          setActiveCity(city);
          setIsLocated(true);
          setAlertDismissed(false);
          setLocationError(null);
          setLocating(false);
          console.info('[HomePage] 定位成功，当前城市:', city);
        } catch {
          setLocationError('无法解析当前位置，请稍后重试。');
          setLocating(false);
        }
      },
      (error) => {
        clearLocateTimer();
        let msg = '定位失败，请稍后重试。';
        switch (error.code) {
          case error.PERMISSION_DENIED:
            msg = '您已拒绝定位授权，可在浏览器设置中开启后重试。';
            break;
          case error.POSITION_UNAVAILABLE:
            msg = '位置信息不可用，请稍后重试。';
            break;
          case error.TIMEOUT:
            msg = '定位超时，请稍后重试。';
            break;
        }
        setLocationError(msg);
        setLocating(false);
        console.warn('[HomePage] 定位失败:', error.message);
      },
      {
        enableHighAccuracy: false,
        timeout: 8000,
        maximumAge: 0,
      }
    );
  }, [clearLocateTimer]);

  const handleDismissAlert = useCallback(() => {
    setLocationError(null);
    setAlertDismissed(true);
  }, []);

  const handleManualSelect = useCallback(() => {
    setLocationError(null);
    // 自动切到天气 tab 并展开
    setActiveTab('weather');
  }, []);

  const showAlert = !alertDismissed;

  // 时光机：跳转到指定历史节点
  const handleTimeTravel = (nodeId: string) => {
    if (simStarted) return;
    const node = TIME_MACHINE_NODES.find((n) => n.id === nodeId);
    if (!node) return;
    setTimeMachineId(nodeId);
    setSimStartTime(null);
    // 当前时间线节点（现在/近期/中期/1年内/5 年、10 年前，以及 2006/2010/2012 真实历史年份）= current 时间线
    const currentTlIds = new Set(['now', '1h', '6h', '1d', '7d', '15d', '1m', '2m', '3m', '6m', '1y', 'y5y', 'y10y', 'y2006', 'y2010', 'y2012']);
    // 有对应虚拟时间线的历史年份节点（2015 趋势猎手、2020 波动之王）
    const tlMap: Record<string, string> = {
      y2015: 'trend-hunter',
      y2020: 'volatility-king',
    };
    const isCurrent = currentTlIds.has(nodeId);
    const newTlId = isCurrent ? 'current' : tlMap[nodeId] ?? 'fx-warrior';

    // 大跨度年份跳转时点亮流光，强化“穿越”反馈
    if (node.targetYear !== undefined) triggerWarp();

    // 计算 simTime
    if (newTlId === 'current') {
      // 当前时间线：时光机节点对应真实过去时间（年份节点落到该年 1 月 1 日，标签与落点一致）
      const now = new Date();
      setCurrentTimeMs(now.getTime());
      const target = node.targetYear !== undefined
        ? new Date(node.targetYear, 0, 1)
        : new Date(
            now.getTime() +
              (node.offsetHours !== undefined
                ? node.offsetHours * 3600 * 1000
                : (node.offsetDays ?? 0) * 86400000),
          );
      setSimTime(target);
    } else {
      // 虚拟时间线：年份节点落到该时间线内最接近目标年的时点，其余节点从终点前 7 天切入
      const tl = TIMELINES.find((t) => t.id === newTlId);
      if (tl) {
        const startDate = new Date(tl.startYear, 0, 1);
        const endDate = new Date(startDate.getTime() + tl.durationDays * 86400000);
        if (node.targetYear !== undefined) {
          const targetMs = new Date(node.targetYear, 0, 1).getTime();
          const clampedMs = Math.min(
            Math.max(targetMs, startDate.getTime()),
            endDate.getTime() - 86400000,
          );
          setSimTime(new Date(clampedMs));
        } else {
          setSimTime(new Date(endDate.getTime() - 7 * 86400000));
        }
      }
    }

    // 联动时间线
    if (newTlId !== timelineId) {
      setTimelineId(newTlId);
    }
  };

  const handleTimelineChange = (newTimelineId: string) => {
    if (simStarted) return;
    const timeline = TIMELINES.find((t) => t.id === newTimelineId);
    if (!timeline) return;

    const startMs = new Date(timeline.startYear, 0, 1).getTime();
    const nowMs = Date.now();
    const endMs = newTimelineId === 'current'
      ? nowMs
      : startMs + timeline.durationDays * 86400000;
    if (newTimelineId === 'current') setCurrentTimeMs(nowMs);
    setTimelineId(newTimelineId);
    setTimeMachineId(newTimelineId === 'current' ? '7d' : '');
    setSimStartTime(null);
    setSimTime(new Date(endMs - 7 * 86400000));
    setIsRunning(false);
  };

  const handleReturnToNow = () => {
    if (simStarted) return;
    setTimeMachineId('now');
    setSimStartTime(null);
    const now = new Date();
    setCurrentTimeMs(now.getTime());
    setSimTime(now);
    if (timelineId !== 'current') {
      setTimelineId('current');
    }
  };

  const isTimeTraveling = timeMachineId !== 'now';
  const activeNews = currentTimeline.news.find((n) => n.id === activeNewsId) ?? null;
  const speedText = SPEED_OPTIONS.find((o) => o.value === speed)?.label ?? `${speed}x`;
  const simStatus = !simStarted
    ? { label: '待启动', dot: 'bg-slate-400' }
    : isRunning
      ? { label: '运行中', dot: 'bg-emerald-400' }
      : { label: '已暂停', dot: 'bg-amber-300' };
  const handleSkipToEnd = () => {
    const tl = TIMELINES.find((t) => t.id === timelineId);
    if (!tl) return;
    let endDate: Date;
    if (timelineId === 'current') {
      endDate = new Date();
      setCurrentTimeMs(endDate.getTime());
    } else {
      const startDate = new Date(tl.startYear, 0, 1);
      endDate = new Date(startDate.getTime() + tl.durationDays * 86400000);
    }
    setSimTime(endDate);
    if (!isRunning && simStarted) setIsRunning(true);
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-primary/5 via-background to-info/5">
      {/* 单层灵动顶栏：品牌 + 胶囊导航 + 本地时钟 */}
      <header className="sticky top-0 z-50 w-full border-b border-border/40 bg-background/80 backdrop-blur-xl">
        <div className="max-w-5xl xl:max-w-7xl 2xl:max-w-[1440px] mx-auto px-3 sm:px-4 md:px-6 flex h-14 md:h-16 items-center gap-2 sm:gap-3 md:gap-5">
          <motion.div
            initial={{ opacity: 0, x: -10 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.5, ease: 'easeOut' }}
            className="flex shrink-0 items-center gap-2.5"
          >
            <div className="size-8 md:size-9 rounded-lg bg-gradient-to-br from-primary to-warning text-primary-foreground flex items-center justify-center shadow-sm ring-1 ring-inset ring-white/40">
              <Gem className="size-4 md:size-5" />
            </div>
            <div className="hidden sm:block">
              <h1 className="text-base font-bold tracking-tight leading-tight">{SITE_NAME}</h1>
              <p className="text-[11px] text-muted-foreground leading-tight">{SITE_TAGLINE}</p>
            </div>
          </motion.div>

          <nav
            aria-label="模块切换"
            className="mx-auto flex min-w-0 items-center gap-0.5 overflow-x-auto rounded-full border border-border/60 bg-card/60 p-1 shadow-[0_1px_2px_rgba(24,39,75,0.04)] backdrop-blur-sm scrollbar-hide"
          >
            <div role="tablist" aria-label="数据模块" className="flex items-center gap-0.5">
              {TABS.map((tab) => {
                const Icon = tab.icon;
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    role="tab"
                    id={`tab-${tab.id}`}
                    aria-selected={isActive}
                    aria-controls={`panel-${tab.id}`}
                    tabIndex={isActive ? 0 : -1}
                    onClick={() => setActiveTab(tab.id)}
                    onKeyDown={(e) => {
                      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
                      e.preventDefault();
                      const index = TABS.findIndex((t) => t.id === activeTab);
                      const next =
                        e.key === 'ArrowRight'
                          ? (index + 1) % TABS.length
                          : (index - 1 + TABS.length) % TABS.length;
                      setActiveTab(TABS[next].id);
                      document
                        .getElementById(`tab-${TABS[next].id}`)
                        ?.scrollIntoView({ inline: 'nearest', block: 'nearest' });
                      document.getElementById(`tab-${TABS[next].id}`)?.focus();
                    }}
                    className={`relative flex items-center gap-1 sm:gap-1.5 rounded-full px-2.5 sm:px-3 py-1.5 text-[11px] sm:text-xs font-medium whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 focus-visible:ring-offset-1 md:px-4 md:text-sm ${
                      isActive
                        ? 'text-foreground font-semibold'
                        : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    {isActive && (
                      <motion.span
                        layoutId="nav-pill"
                        className="absolute inset-0 rounded-full bg-primary/10 ring-1 ring-inset ring-primary/25"
                        transition={{ type: 'spring', stiffness: 400, damping: 32 }}
                      />
                    )}
                    <span className="relative z-10 flex items-center gap-1 sm:gap-1.5">
                      <Icon className={`size-3.5 sm:size-4 ${isActive ? 'text-primary' : ''}`} />
                      {tab.label}
                    </span>
                  </button>
                );
              })}
            </div>
          </nav>

          <div className="hidden shrink-0 items-center gap-3 md:flex">
            <LiveClock />
            <span className="h-8 w-px bg-border/60" />
            <span className="inline-flex items-center gap-1.5 text-[11px] text-muted-foreground">
              <span
                className={`size-1.5 rounded-full ${
                  simStarted && isRunning
                    ? 'bg-emerald-500 animate-pulse'
                    : 'bg-muted-foreground/40'
                }`}
              />
              {simStarted && isRunning ? '模拟运行中' : '实时数据'}
            </span>
          </div>
        </div>
      </header>

      {/* 主内容区 */}
      <main className="max-w-5xl xl:max-w-7xl 2xl:max-w-[1440px] mx-auto px-4 md:px-6 py-6 md:py-8">

        {/* 天气提醒横幅（只在天气 tab 且有提醒时显示） */}
        {activeTab === 'weather' && showAlert && (
          <motion.div
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            className="mb-4"
          >
            <WeatherAlertSection
              weather={!locating && !locationError ? currentWeather : null}
              locating={locating}
              locationError={locationError}
              locationCity={
                !locating && !locationError && isLocated ? activeCity : null
              }
              onDismiss={handleDismissAlert}
              onManualSelect={handleManualSelect}
              onRetryLocate={handleLocate}
            />
          </motion.div>
        )}

        {/* Tab 内容区 */}
        <AnimatePresence mode="wait">
          <Suspense
            fallback={
              <div className="py-10 text-center text-sm text-muted-foreground">
                加载中...
              </div>
            }
          >
          <motion.div
            key={activeTab}
            role="tabpanel"
            id={`panel-${activeTab}`}
            aria-labelledby={`tab-${activeTab}`}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
            className="space-y-4"
          >
            {activeTab === 'weather' && (
              <WeatherSection
                city={activeCity}
                onCityChange={handleCityChange}
                onWeatherDataChange={handleWeatherDataChange}
                onLocate={handleLocate}
                locating={locating}
                isLocated={isLocated}
              />
            )}
            {activeTab === 'exchange' && <ExchangeSection />}
            {activeTab === 'gold' && <GoldSection />}
                        {activeTab === 'forex' && (
              <div
                className="fx-cockpit relative isolate overflow-hidden rounded-2xl border border-white/10 p-3 md:p-4"
                style={{ boxShadow: '0 30px 70px -32px rgba(2, 6, 23, 0.6)' }}
              >
                <div className="relative z-10 space-y-4">
                  {/* 时间控制舱 */}
                  <section
                    className={`relative overflow-hidden rounded-xl border transition-colors duration-300 ${
                      isWarping ? 'border-cyan-300/50' : 'border-white/10'
                    }`}
                    style={{
                      backgroundImage:
                        'linear-gradient(180deg, hsl(222 36% 9% / 0.94), hsl(222 47% 4% / 0.97))',
                      boxShadow: 'inset 0 1px 0 hsl(210 40% 96% / 0.06)',
                    }}
                  >
                    <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-cyan-300/60 to-transparent" />
                    {isWarping && (
                      <div aria-hidden="true" className="pointer-events-none absolute inset-0">
                        <div className="absolute inset-x-0 top-1/2 h-px -translate-y-1/2 animate-pulse bg-gradient-to-r from-transparent via-cyan-300/80 to-transparent" />
                        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,rgba(34,211,238,0.18),transparent_70%)]" />
                      </div>
                    )}

                    <div className="relative z-10 space-y-4 p-4 md:p-5">
                      {/* 主时钟 + 倍速拨盘 */}
                      <div className="flex flex-wrap items-start justify-between gap-4">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 text-[10px] uppercase tracking-[0.22em] text-white/35">
                            <Clock className="size-3" />
                            <span>sim clock</span>
                            {isTimeTraveling && (
                              <span className="rounded-full border border-amber-300/30 bg-amber-300/10 px-2 py-0.5 text-[10px] normal-case tracking-normal text-amber-200">
                                时光机
                              </span>
                            )}
                          </div>
                          <div className="mt-2 flex items-baseline gap-2.5">
                            <span className="font-mono text-[28px] font-semibold leading-none tracking-tight tabular-nums text-white md:text-[34px]">
                              {formatSimTime(simTime)}
                            </span>
                            <span className="font-mono text-sm tabular-nums text-white/45">
                              {formatSimDate(simTime)}
                            </span>
                          </div>
                          <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-white/45">
                            <span className="inline-flex items-center gap-1.5">
                              <span
                                className={`size-1.5 rounded-full ${simStatus.dot} ${
                                  simStarted && isRunning ? 'animate-pulse' : ''
                                }`}
                              />
                              {simStatus.label}
                            </span>
                            <span>
                              起点{' '}
                              <span className="font-mono tabular-nums text-white/70">
                                {simStartTime ? formatSimDate(simStartTime) : '--'}
                              </span>
                            </span>
                            <span>
                              倍率{' '}
                              <span className="font-mono tabular-nums text-cyan-300">
                                {speedText}
                              </span>
                            </span>
                            <span className="text-white/30">{currentTimeline.name}</span>
                          </div>
                        </div>

                        <div className="flex flex-col items-end gap-1.5">
                          <span className="text-[10px] uppercase tracking-[0.22em] text-white/35">
                            speed
                          </span>
                          <div
                            role="group"
                            aria-label="倍速选择"
                            className="flex flex-wrap items-center justify-end gap-0.5 rounded-lg border border-white/10 bg-white/[0.03] p-0.5"
                          >
                            {SPEED_OPTIONS.filter((s) => s.type === 'normal').map((s) => (
                              <button
                                key={s.value}
                                onClick={() => handleSpeedSelect(s.value)}
                                aria-pressed={speed === s.value}
                                aria-label={`倍速 ${s.label}`}
                                className={`h-7 w-9 rounded-md font-mono text-[11px] tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300/50 ${
                                  speed === s.value
                                    ? 'bg-white text-slate-950 shadow-sm'
                                    : 'text-white/45 hover:bg-white/10 hover:text-white'
                                }`}
                              >
                                {s.label}
                              </button>
                            ))}
                          </div>
                          <div className="flex items-center justify-end gap-1">
                            {SPEED_OPTIONS.filter((s) => s.type !== 'normal').map((s) => {
                              const active = speed === s.value;
                              const isWarp = s.type === 'warp';
                              return (
                                <button
                                  key={s.value}
                                  onClick={() => handleSpeedSelect(s.value)}
                                  aria-pressed={active}
                                  aria-label={`倍速 ${s.label}`}
                                  className={`flex h-7 items-center gap-1 rounded-md border px-2 text-[11px] font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300/50 ${
                                    active
                                      ? isWarp
                                        ? 'border-purple-300/50 bg-purple-500/30 text-purple-100 shadow-[0_0_16px_rgba(168,85,247,0.45)]'
                                        : 'border-amber-300/50 bg-amber-400/25 text-amber-100 shadow-[0_0_16px_rgba(251,191,36,0.4)]'
                                      : isWarp
                                        ? 'border-purple-300/20 text-purple-200/70 hover:border-purple-300/40 hover:text-purple-100'
                                        : 'border-amber-300/20 text-amber-200/70 hover:border-amber-300/40 hover:text-amber-100'
                                  }`}
                                >
                                  {isWarp ? (
                                    <Sparkles className="size-3" />
                                  ) : (
                                    <Rocket className="size-3" />
                                  )}
                                  {s.label}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      </div>

                      {/* 时间线标尺 + 新闻锚点 */}
                      <div className="rounded-lg border border-white/10 bg-black/25 px-3 py-2.5">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="text-white/40">时间线进度</span>
                          <span className="font-mono font-medium tabular-nums text-white/75">
                            {timelineProgress.toFixed(1)}%
                          </span>
                        </div>
                        <div className="relative mt-2.5 h-7">
                          <div className="absolute inset-x-0 top-[13px] h-1 rounded-full bg-white/10" />
                          <div
                            className="absolute left-0 top-[13px] h-1 rounded-full bg-gradient-to-r from-cyan-400 via-sky-400 to-emerald-400 shadow-[0_0_12px_rgba(34,211,238,0.5)] transition-[width] duration-300"
                            style={{ width: `${timelineProgress}%` }}
                          />
                          <div
                            className="absolute top-[9px] size-2.5 -translate-x-1/2 rounded-full border-2 border-white bg-cyan-400 shadow-[0_0_10px_rgba(34,211,238,0.9)] transition-[left] duration-300"
                            style={{ left: `${timelineProgress}%` }}
                          />
                          {timelineId !== 'current' &&
                            currentTimeline.news.map((n) => {
                              const pos = Math.min(
                                100,
                                Math.max(
                                  0,
                                  (n.dayOffset / Math.max(1, currentTimeline.durationDays)) * 100,
                                ),
                              );
                              const active = activeNewsId === n.id;
                              return (
                                <button
                                  key={n.id}
                                  type="button"
                                  onMouseEnter={() => setActiveNewsId(n.id)}
                                  onMouseLeave={() => setActiveNewsId(null)}
                                  onFocus={() => setActiveNewsId(n.id)}
                                  onBlur={() => setActiveNewsId(null)}
                                  onClick={() => setActiveNewsId(n.id)}
                                  aria-label={n.headline}
                                  className="absolute top-[5px] flex size-5 -translate-x-1/2 items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300/60"
                                  style={{ left: `${pos}%` }}
                                >
                                  <span
                                    className={`block size-2.5 rotate-45 border transition-transform hover:scale-125 ${
                                      active
                                        ? 'scale-125 border-amber-200 bg-amber-300'
                                        : n.impact === 'bullish'
                                          ? 'border-rose-200/70 bg-rose-400/80'
                                          : n.impact === 'bearish'
                                            ? 'border-emerald-200/70 bg-emerald-400/80'
                                            : 'border-white/60 bg-white/60'
                                    }`}
                                  />
                                </button>
                              );
                            })}
                        </div>
                        <div className="flex items-center justify-between font-mono text-[10px] tabular-nums text-white/30">
                          <span>
                            {formatSimDate(
                              timelineId === 'current'
                                ? new Date(
                                    simStartTime ? simStartTime.getTime() : simTime.getTime(),
                                  )
                                : new Date(timelineStartMs),
                            )}
                          </span>
                          <span>{formatSimDate(new Date(timelineEndMs))}</span>
                        </div>
                        <div className="mt-1 min-h-[18px] text-[11px] leading-relaxed text-white/50">
                          {activeNews ? (
                            <span>
                              <span className="font-mono tabular-nums text-amber-200">
                                {formatSimDate(
                                  new Date(timelineStartMs + activeNews.dayOffset * 86400000),
                                )}
                              </span>
                              <span className="mx-1.5 text-white/25">·</span>
                              {activeNews.headline}
                            </span>
                          ) : (
                            <span className="text-white/35">
                              {timelineId === 'current'
                                ? '当前时间线不含历史新闻节点，切换到历史时间线可查看事件锚点'
                                : '悬停菱形锚点查看该时间线的历史事件'}
                            </span>
                          )}
                        </div>
                      </div>

                      {/* 时光机节点 + 时间线切换 */}
                      <div className="space-y-2.5 border-t border-white/10 pt-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="mr-1 shrink-0 text-[10px] uppercase tracking-[0.18em] text-white/35">
                            time warp
                          </span>
                          {TIME_MACHINE_NODES.map((n) => {
                            const active = timeMachineId === n.id;
                            return (
                              <button
                                key={n.id}
                                onClick={() => handleTimeTravel(n.id)}
                                disabled={simStarted}
                                aria-pressed={active}
                                className={`rounded-md border px-2 py-1 text-[11px] transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300/50 ${
                                  simStarted ? 'cursor-not-allowed opacity-40' : ''
                                } ${
                                  active
                                    ? 'border-amber-300/50 bg-amber-300/15 text-amber-100'
                                    : 'border-white/10 text-white/50 hover:border-white/25 hover:text-white/85'
                                }`}
                              >
                                {n.label}
                              </button>
                            );
                          })}
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <Globe className="size-3.5 text-white/35" />
                          <Select
                            value={timelineId}
                            onValueChange={handleTimelineChange}
                            disabled={simStarted}
                          >
                            <SelectTrigger className="h-8 w-[180px] border-white/10 bg-white/[0.04] text-xs text-white/80">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent className="fx-surface border-white/10 text-slate-100">
                              {TIMELINES.map((tl) => (
                                <SelectItem
                                  key={tl.id}
                                  value={tl.id}
                                  className="text-xs"
                                >
                                  {tl.name}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                          {isTimeTraveling && (
                            <Button
                              variant="outline"
                              size="sm"
                              className="h-8 gap-1 border-white/15 bg-white/[0.03] text-xs text-white/80 hover:bg-white/10 hover:text-white"
                              onClick={handleReturnToNow}
                              disabled={simStarted}
                            >
                              <RotateCcw className="size-3.5" />
                              返回最近
                            </Button>
                          )}
                          {simStarted && (
                            <span className="inline-flex items-center gap-1.5 rounded-md border border-white/10 bg-white/[0.03] px-2 py-1 text-[11px] text-white/45">
                              <Clock className="size-3" />
                              模拟进行中
                            </span>
                          )}
                          <span className="ml-auto text-[11px] text-white/30">
                            切换节点 / 时间线会重置模拟
                          </span>
                        </div>
                      </div>
                    </div>
                  </section>

                <ForexTradingSection
                  simTime={simTime}
                  isRunning={isRunning}
                  isTimeTraveling={isTimeTraveling}
                  timelineId={timelineId}
                  timelineStartMs={timelineStartMs}
                  timelineEndMs={timelineEndMs}
                  // 新闻「第 N 天」以本次模拟起点为基准：current 用进度窗口起点，虚拟时间线用时间线起点
                  newsAnchorMs={timelineId === 'current' ? progressStartMs : timelineStartMs}
                  simStarted={simStarted}
                  initialBalance={initialBalance}
                  onTimelineChange={handleTimelineChange}
                  onStartSimulation={(startTime) => {
                    // 重启时子组件传入修正后的起点；闭包里的 simTime 在该场景已过期
                    if (!(startTime instanceof Date) || isNaN(startTime.getTime()) || startTime.getTime() === 0) {
                      import('sonner').then(({ toast }) => {
                        toast.error('模拟起点时间无效，请重新选择时间节点');
                      });
                      return;
                    }
                    // 仅首次开始模拟时固定起点与终点；暂停后继续不能改写，否则进度窗口和「起点」会被重置
                    if (!simStarted) {
                      // 当前时间线的终点固定为「开始模拟的那一刻」，进度窗口才有意义
                      if (timelineId === 'current') setCurrentTimeMs(Date.now());
                      setSimStartTime(startTime);
                      setSimStarted(true);
                    }
                    setIsRunning(true);
                  }}
                  onPauseSimulation={() => setIsRunning(false)}
                  onEndSimulation={() => {
                    setIsRunning(false);
                    setSimStarted(false);
                    setSimStartTime(null);
                  }}
                  onInitialBalanceChange={(val) => setInitialBalance(Number.isFinite(val) ? Math.max(100, val) : 10000)}
                  onSkipToEnd={handleSkipToEnd}
                />
                </div>
              </div>
            )
          }
          </motion.div>
        </Suspense>
        </AnimatePresence>

        {/* Footer */}
        <footer className="text-center text-xs text-muted-foreground pt-8 pb-4 mt-8 border-t border-border/30">
          <p>{SITE_COPYRIGHT}</p>
          <p className="mt-1">面向个人用户的轻量数据查询工具站</p>
          <p className="mt-1">外汇模拟交易使用虚拟资金，仅供学习体验</p>
          <p className="mt-2 text-[11px] text-muted-foreground/70 font-mono">{SITE_NAME} {SITE_VERSION}</p>
        </footer>
      </main>
    </div>
  );
}

