import { Clock, RotateCcw, Rocket, Sparkles, Globe } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { TIMELINES } from '@/data/forex-trading';
import { formatSimDate, formatSimTime } from './home-time';
import { SPEED_OPTIONS, TIME_MACHINE_NODES } from './time-machine';
import type { TimeMachineController } from './useTimeMachine';

/** FX 时光机控制舱：主时钟、倍速拨盘、时间线进度与新闻锚点、时光机节点与时间线切换。 */
export default function TimeMachinePanel({ tm }: { tm: TimeMachineController }) {
  const {
    simTime,
    speed,
    isRunning,
    simStarted,
    timeMachineId,
    timelineId,
    simStartTime,
    isWarping,
    currentTimeline,
    timelineEndMs,
    progressStartMs,
    timelineProgress,
    timelineNews,
    isTimeTraveling,
    activeNews,
    speedText,
    simStatus,
    setActiveNewsId,
    handleSpeedSelect,
    handleTimeTravel,
    handleTimelineChange,
    handleReturnToNow,
  } = tm;

  const rawWindowDays = Math.max((timelineEndMs - progressStartMs) / 86400000, 0);
  const windowDays = Math.max(rawWindowDays, 1);
  const windowLabel = rawWindowDays < 1 / 24
    ? '现在'
    : rawWindowDays >= 365
      ? `${(rawWindowDays / 365).toFixed(1)} 年`
      : `${Math.max(1, Math.round(rawWindowDays))} 天`;
  // 长窗口按天数比例铺锚点会全部挤在 0% 附近，超过 400 天折叠为文字提示
  const showNewsAnchors = rawWindowDays <= 400;

  return (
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
                  className={`h-7 min-w-9 px-1.5 rounded-md font-mono text-[11px] tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300/50 ${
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
            <span className="text-white/40">时间线进度 · 窗口 {windowLabel}</span>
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
            {showNewsAnchors && timelineNews.map((n) => {
              const pos = Math.min(100, Math.max(0, (n.dayOffset / windowDays) * 100));
              const active = tm.activeNewsId === n.id;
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
            {!showNewsAnchors && (
              <span className="absolute inset-x-0 top-[5px] text-center text-[10px] text-white/30">
                长窗口 · 新闻锚点已折叠，见快讯面板
              </span>
            )}
          </div>
          <div className="flex items-center justify-between font-mono text-[10px] tabular-nums text-white/30">
            <span>{formatSimDate(new Date(progressStartMs))}</span>
            <span>{formatSimDate(new Date(timelineEndMs))}</span>
          </div>
          <div className="mt-1 min-h-[18px] text-[11px] leading-relaxed text-white/50">
            {activeNews ? (
              <span>
                <span className="font-mono tabular-nums text-amber-200">
                  {formatSimDate(new Date(timelineStartMsOf(tm) + activeNews.dayOffset * 86400000))}
                </span>
                <span className="mx-1.5 text-white/25">·</span>
                {activeNews.headline}
              </span>
            ) : (
              <span className="text-white/35">
                {timelineNews.length > 0
                  ? '悬停菱形锚点查看本时间线的新闻事件'
                  : '当前进度窗口内没有新闻节点'}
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
  );
}

/** 新闻日期以进度窗口起点为锚（current 为本次模拟起点，独立时间线为时间线起点）。 */
function timelineStartMsOf(tm: TimeMachineController): number {
  return tm.timelineId === 'current' ? tm.progressStartMs : tm.timelineStartMs;
}