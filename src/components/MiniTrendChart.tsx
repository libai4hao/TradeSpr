import { useId, useMemo, useRef, useState, type PointerEvent } from 'react';
import {
  buildAreaPath,
  buildSmoothLinePath,
  buildStraightLinePath,
  buildTrendPoints,
  findNearestIndex,
} from './trend-geometry';

type ChartTrend = 'up' | 'down' | 'flat';

function deriveTrend(data: Array<{ value: number }>): ChartTrend {
  const first = data[0]?.value;
  const last = data.at(-1)?.value;
  if (first === undefined || last === undefined) return 'flat';
  if (last > first) return 'up';
  if (last < first) return 'down';
  return 'flat';
}

const TREND_LABELS: Record<ChartTrend, string> = {
  up: '上涨走势图',
  down: '下跌走势图',
  flat: '持平走势图',
};

interface MiniTrendChartProps {
  data: Array<{ date: string; value: number }>;
  color: string;
  height?: number;
  /** 涨/跌/持平；缺省时按数据首尾推断（与调用方徽章口径不一致时以显式传值为准） */
  trend?: ChartTrend;
  /** 是否使用 Catmull-Rom 平滑（默认 true）；真实稀疏数据建议传 false，逐点直连 */
  smooth?: boolean;
  /** 是否在每个采样点画圆点，直观展示真实数据点数 */
  showPoints?: boolean;
  /** 无障碍描述；缺省用趋势文案 */
  ariaLabel?: string;
}

/**
 * 迷你面积趋势图 - 卡片内使用
 * 无坐标轴、无图例，只展示趋势形态；用纯 SVG 绘制，避免为 60px 图表加载 ECharts。
 */
export default function MiniTrendChart({
  data,
  color,
  height = 60,
  trend,
  smooth = true,
  showPoints = false,
  ariaLabel,
}: MiniTrendChartProps) {
  const effectiveTrend = trend ?? deriveTrend(data);
  const gradientId = `trend-${useId().replace(/:/g, '')}`;
  const containerRef = useRef<HTMLDivElement>(null);
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);

  const { points, linePath, areaPath } = useMemo(() => {
    const values = data.map((d) => d.value);
    const nextPoints = buildTrendPoints(values, height);
    const linePath = smooth ? buildSmoothLinePath(nextPoints) : buildStraightLinePath(nextPoints);
    return {
      points: nextPoints,
      linePath,
      areaPath: buildAreaPath(nextPoints, height, smooth),
    };
  }, [data, height, smooth]);

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const index = findNearestIndex(event.clientX - rect.left, rect.width, data.length);
    setHoverIndex(index >= 0 ? index : null);
  };

  const hoverPoint = hoverIndex !== null ? points[hoverIndex] : undefined;
  const hoverDatum = hoverIndex !== null ? data[hoverIndex] : undefined;

  return (
    <div
      ref={containerRef}
      style={{ height }}
      className="relative w-full -mx-1"
      role="img"
      aria-label={ariaLabel ?? TREND_LABELS[effectiveTrend]}
      data-trend={effectiveTrend}
      onPointerMove={handlePointerMove}
      onPointerLeave={() => setHoverIndex(null)}
    >
      {points.length > 0 && (
        <svg
          viewBox={`0 0 100 ${height}`}
          preserveAspectRatio="none"
          className="h-full w-full overflow-visible"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={color} stopOpacity={0.19} />
              <stop offset="100%" stopColor={color} stopOpacity={0.02} />
            </linearGradient>
          </defs>
          {points.length > 1 && (
            <path d={areaPath} fill={`url(#${gradientId})`} stroke="none" />
          )}
          <path
            d={linePath}
            fill="none"
            stroke={color}
            strokeWidth={1.5}
            strokeLinecap="round"
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
          />
          {hoverPoint && hoverDatum && (
            <line
              x1={hoverPoint.x}
              y1={4}
              x2={hoverPoint.x}
              y2={height}
              stroke={color}
              strokeOpacity={0.3}
              strokeWidth={1}
              vectorEffect="non-scaling-stroke"
            />
          )}
        </svg>
      )}
      {/* 采样点圆点用 HTML 绝对定位，避免 SVG preserveAspectRatio="none" 横向拉伸变形 */}
      {showPoints &&
        points.map((point, index) => (
          <span
            key={`${data[index]?.date ?? index}-${index}`}
            aria-hidden="true"
            className="pointer-events-none absolute size-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full border border-background"
            style={{
              left: `${point.x}%`,
              top: `${(point.y / Math.max(height, 1)) * 100}%`,
              backgroundColor: color,
              opacity: 0.8,
            }}
          />
        ))}
      {hoverPoint && hoverDatum && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute z-10 size-2 -translate-x-1/2 -translate-y-1/2 rounded-full border border-background"
          style={{
            left: `${hoverPoint.x}%`,
            top: `${(hoverPoint.y / Math.max(height, 1)) * 100}%`,
            backgroundColor: color,
          }}
        />
      )}
      {hoverPoint && hoverDatum && (
        <div
          className="pointer-events-none absolute z-10 -top-7 whitespace-nowrap rounded-md border border-border/60 bg-popover px-1.5 py-0.5 text-[10px] text-popover-foreground shadow-sm"
          style={{
            left: `${hoverPoint.x}%`,
            transform:
              hoverPoint.x > 70
                ? 'translateX(-100%)'
                : hoverPoint.x < 30
                  ? 'translateX(0)'
                  : 'translateX(-50%)',
          }}
        >
          {hoverDatum.date} · {hoverDatum.value}
        </div>
      )}
    </div>
  );
}