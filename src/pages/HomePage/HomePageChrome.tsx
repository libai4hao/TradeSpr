import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { Gem } from 'lucide-react';
import {
  SITE_COPYRIGHT,
  SITE_NAME,
  SITE_TAGLINE,
  SITE_VERSION,
} from '@/config/site';
import { formatSimTime, formatSimDate } from './home-time';
import { TABS, type TabId } from './home-tabs';
import { getWeatherConfig } from '@/config/weather';
import { getMarketConfig } from '@/config/market';

/**
 * 顶栏状态语义：只描述「当前 Tab」的真实节奏，不再用一盏灯笼统显示「行情日更」。
 * - 天气：按天气配置的刷新间隔
 * - 汇率：按行情配置的刷新间隔（useExchangeRates 定时自动刷新）
 * - 黄金：数据源按日归档，日更
 * - FX 模拟：展示模拟运行状态
 */
function getHeaderStatus(
  activeTab: TabId,
  simStarted: boolean,
  isRunning: boolean,
): { text: string; dotClass: string; pulse: boolean } {
  if (activeTab === 'forex') {
    if (simStarted && isRunning) {
      return { text: '模拟运行中', dotClass: 'bg-emerald-500', pulse: true };
    }
    if (simStarted) {
      return { text: '模拟已暂停', dotClass: 'bg-amber-400', pulse: false };
    }
    return { text: 'FX 模拟 · 待启动', dotClass: 'bg-muted-foreground/40', pulse: false };
  }
  if (activeTab === 'weather') {
    return {
      text: `天气 · 每 ${getWeatherConfig().refreshIntervalMinutes} 分钟刷新`,
      dotClass: 'bg-muted-foreground/40',
      pulse: false,
    };
  }
  if (activeTab === 'exchange') {
    return {
      text: `汇率 · 每 ${getMarketConfig().refreshIntervalMinutes} 分钟刷新`,
      dotClass: 'bg-muted-foreground/40',
      pulse: false,
    };
  }
  return { text: '金价 · 日更', dotClass: 'bg-muted-foreground/40', pulse: false };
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

interface SiteHeaderProps {
  activeTab: TabId;
  onTabChange: (tab: TabId) => void;
  simStarted: boolean;
  isRunning: boolean;
}

export function SiteHeader({
  activeTab,
  onTabChange,
  simStarted,
  isRunning,
}: SiteHeaderProps) {
  const headerStatus = getHeaderStatus(activeTab, simStarted, isRunning);

  // 窄屏模块导航可横向滚动：选中项变化（含首次挂载、窗口变窄）后自动滚动到可见区域
  useEffect(() => {
    const revealActiveTab = () => {
      const nav = document.getElementById('module-nav');
      const tab = document.getElementById(`tab-${activeTab}`);
      if (!nav || !tab || nav.scrollWidth <= nav.clientWidth) return;
      const navRect = nav.getBoundingClientRect();
      const tabRect = tab.getBoundingClientRect();
      const margin = 8;
      let nextLeft: number | null = null;
      if (tabRect.left < navRect.left + margin) {
        nextLeft = nav.scrollLeft + tabRect.left - navRect.left - margin;
      } else if (tabRect.right > navRect.right - margin) {
        nextLeft = nav.scrollLeft + tabRect.right - navRect.right + margin;
      }
      if (nextLeft !== null) {
        nav.scrollTo({ left: Math.max(0, nextLeft), behavior: 'smooth' });
      }
    };
    revealActiveTab();
    window.addEventListener('resize', revealActiveTab);
    return () => window.removeEventListener('resize', revealActiveTab);
  }, [activeTab]);

  return (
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
          id="module-nav"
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
                  onClick={() => onTabChange(tab.id)}
                  onKeyDown={(e) => {
                    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
                    e.preventDefault();
                    const index = TABS.findIndex((t) => t.id === activeTab);
                    const next =
                      e.key === 'ArrowRight'
                        ? (index + 1) % TABS.length
                        : (index - 1 + TABS.length) % TABS.length;
                    onTabChange(TABS[next].id);
                    document
                      .getElementById(`tab-${TABS[next].id}`)
                      ?.scrollIntoView({ inline: 'nearest', block: 'nearest' });
                    document.getElementById(`tab-${TABS[next].id}`)?.focus();
                  }}
                  className={`relative flex shrink-0 items-center gap-1 sm:gap-1.5 rounded-full px-2 sm:px-3 py-1.5 text-[11px] sm:text-xs font-medium whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 focus-visible:ring-offset-1 md:px-4 md:text-sm ${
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
              aria-hidden="true"
              className={`size-1.5 rounded-full ${headerStatus.dotClass} ${
                headerStatus.pulse ? 'animate-pulse' : ''
              }`}
            />
            {headerStatus.text}
          </span>
        </div>
      </div>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="text-center text-xs text-muted-foreground pt-8 pb-4 mt-8 border-t border-border/30">
      <p>{SITE_COPYRIGHT}</p>
      <p className="mt-1">面向个人用户的轻量数据查询工具站</p>
      <p className="mt-1">外汇模拟交易使用虚拟资金，仅供学习体验</p>
      <p className="mt-2 text-[11px] text-muted-foreground/70 font-mono">{SITE_NAME} {SITE_VERSION}</p>
    </footer>
  );
}