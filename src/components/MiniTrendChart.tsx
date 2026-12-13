import { lazy, Suspense, useMemo } from 'react';
import type { EChartsOption } from 'echarts';

const ReactECharts = lazy(() => import('echarts-for-react'));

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
}

/**
 * 迷你面积趋势图 - 卡片内使用
 * 无坐标轴、无图例，只展示趋势形态
 */
export default function MiniTrendChart({
  data,
  color,
  height = 60,
  trend,
}: MiniTrendChartProps) {
  const effectiveTrend = trend ?? deriveTrend(data);
  const option = useMemo<EChartsOption>(() => {
    const values = data.map((d) => d.value);
    const dates = data.map((d) => d.date);
    const min = values.length > 0 ? Math.min(...values) : 0;
    const max = values.length > 0 ? Math.max(...values) : 1;
    const pad = (max - min) * 0.2;

    return {
      tooltip: {
        trigger: 'axis',
        backgroundColor: 'rgba(255, 255, 255, 0.95)',
        borderWidth: 0,
        textStyle: { color: '#333', fontSize: 12 },
        formatter: (params: unknown) => {
          const arr = Array.isArray(params) ? params : [];
          if (arr.length === 0) return '';
          const p = arr[0] as { name: string; value: number };
          return `${p.name}<br/>${p.value}`;
        },
      },
      grid: {
        left: 0,
        right: 0,
        top: 4,
        bottom: 0,
        containLabel: false,
      },
      xAxis: {
        type: 'category',
        data: dates,
        show: false,
      },
      yAxis: {
        type: 'value',
        show: false,
        min: min - pad,
        max: max + pad,
      },
      series: [
        {
          type: 'line',
          data: values,
          smooth: true,
          symbol: 'none',
          lineStyle: {
            color,
            width: 1.5,
          },
          areaStyle: {
            color: {
              type: 'linear',
              x: 0,
              y: 0,
              x2: 0,
              y2: 1,
              colorStops: [
                { offset: 0, color: `${color}30` },
                { offset: 1, color: `${color}05` },
              ],
            },
          },
        },
      ],
    };
  }, [data, color]);

  return (
    <div
      style={{ height }}
      className="w-full -mx-1"
      role="img"
      aria-label={TREND_LABELS[effectiveTrend]}
      data-trend={effectiveTrend}
    >
      <Suspense fallback={<div className="h-full w-full animate-pulse rounded bg-muted/30" aria-hidden="true" />}>
        <ReactECharts
          option={option}
          style={{ height: '100%', width: '100%' }}
          opts={{ renderer: 'svg' }}
        />
      </Suspense>
    </div>
  );
}
