import { useState, useEffect, useCallback, useRef, lazy, Suspense } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import WeatherSection from './sections/WeatherSection';
import WeatherAlertSection from './sections/WeatherAlertSection';
import ExchangeSection from './sections/ExchangeSection';
import { SiteFooter, SiteHeader } from './HomePageChrome';
import TimeMachinePanel from './TimeMachinePanel';
import { useTimeMachine } from './useTimeMachine';
import type { TabId } from './home-tabs';
import type { WeatherServiceResponse } from '@/services/weather';

const GoldSection = lazy(() => import('./sections/GoldSection'));
const ForexTradingSection = lazy(() => import('./sections/ForexTradingSection'));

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

export default function HomePage() {
  const [activeTab, setActiveTab] = useState<TabId>('forex'); // 默认首屏：FX 模拟 Tab

  // 定位相关
  const [locating, setLocating] = useState(false);
  const [locationError, setLocationError] = useState<string | null>(null);
  const [activeCity, setActiveCity] = useState(DEFAULT_CITY);
  const [isLocated, setIsLocated] = useState(false);
  const [alertDismissed, setAlertDismissed] = useState(false);
  const [weatherData, setWeatherData] = useState<WeatherServiceResponse | null>(null);

  // FX 时间加速 & 时光机（状态机独立成 hook，控制舱独立成组件）
  const tm = useTimeMachine();
  const {
    simTime,
    isRunning,
    simStarted,
    timelineId,
    timelineStartMs,
    timelineEndMs,
    progressStartMs,
    isTimeTraveling,
    initialBalance,
  } = tm;

  // 告警只使用天气区块实际上报的数据，且城市必须匹配。
  const currentWeather = weatherData?.weather.city === activeCity ? weatherData.weather : null;
  const handleWeatherDataChange = useCallback((data: WeatherServiceResponse | null) => {
    setWeatherData(data);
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
      if (locateTimerRef.current) window.clearTimeout(locateTimerRef.current);
    },
    [],
  );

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

  const { onStartSimulation } = tm;
  const handleStartSimulation = useCallback((startTime: Date) => {
    // 重启时子组件传入修正后的起点；闭包里的 simTime 在该场景已过期
    if (!(startTime instanceof Date) || isNaN(startTime.getTime()) || startTime.getTime() === 0) {
      import('sonner').then(({ toast }) => {
        toast.error('模拟起点时间无效，请重新选择时间节点');
      });
      return;
    }
    onStartSimulation(startTime);
  }, [onStartSimulation]);

  const showAlert = !alertDismissed;

  return (
    <div className="min-h-screen bg-gradient-to-br from-primary/5 via-background to-info/5">
      <SiteHeader
        activeTab={activeTab}
        onTabChange={setActiveTab}
        simStarted={simStarted}
        isRunning={isRunning}
      />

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
                  <TimeMachinePanel tm={tm} />

                  <ForexTradingSection
                    simTime={simTime}
                    isRunning={isRunning}
                    isTimeTraveling={isTimeTraveling}
                    timelineId={timelineId}
                    timelineStartMs={timelineStartMs}
                    timelineEndMs={timelineEndMs}
                    // 新闻「第 N 天」以本次模拟起点为基准：current 用进度窗口起点，独立时间线用时间线起点
                    newsAnchorMs={timelineId === 'current' ? progressStartMs : timelineStartMs}
                    simStarted={simStarted}
                    initialBalance={initialBalance}
                    onTimelineChange={tm.handleTimelineChange}
                    onStartSimulation={handleStartSimulation}
                    onPauseSimulation={tm.onPauseSimulation}
                    onEndSimulation={tm.onEndSimulation}
                    onInitialBalanceChange={tm.onInitialBalanceChange}
                    onSkipToEnd={tm.handleSkipToEnd}
                  />
                </div>
              </div>
            )}
          </motion.div>
        </Suspense>
        </AnimatePresence>

        <SiteFooter />
      </main>
    </div>
  );
}