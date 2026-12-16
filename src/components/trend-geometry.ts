/** 迷你趋势图的纯几何计算，便于单元测试且不依赖图表库。 */

export interface TrendPoint {
  x: number;
  y: number;
}

/** 把数值序列映射到 viewBox 坐标系（宽 100，高 height，顶部留 4px 余量）。 */
export function buildTrendPoints(values: number[], height: number): TrendPoint[] {
  if (values.length === 0) return [];
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min;
  const top = 4;
  const bottom = height;
  const usable = Math.max(bottom - top, 1);
  return values.map((value, index) => {
    const x = values.length === 1 ? 50 : (index / (values.length - 1)) * 100;
    const ratio = span === 0 ? 0.5 : (value - min) / span;
    return { x, y: bottom - ratio * usable };
  });
}

/** 用 Catmull-Rom 转三次贝塞尔生成平滑折线路径。 */
export function buildSmoothLinePath(points: TrendPoint[]): string {
  if (points.length === 0) return '';
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;
  let d = `M ${points[0].x} ${points[0].y}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i - 1] ?? points[i];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[i + 2] ?? p2;
    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = p1.y + (p2.y - p0.y) / 6;
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = p2.y - (p3.y - p1.y) / 6;
    d += ` C ${cp1x} ${cp1y}, ${cp2x} ${cp2y}, ${p2.x} ${p2.y}`;
  }
  return d;
}

/** 折线路径：不做任何平滑，逐点直连，避免把稀疏采样点的噪音画成「丝滑趋势」。 */
export function buildStraightLinePath(points: TrendPoint[]): string {
  if (points.length === 0) return '';
  return points
    .map((p, index) => `${index === 0 ? 'M' : 'L'} ${p.x} ${p.y}`)
    .join(' ');
}

/** 闭合面积路径：折线路径延伸到基线后闭合。smooth=false 时使用不做平滑的折线。 */
export function buildAreaPath(points: TrendPoint[], height: number, smooth = true): string {
  if (points.length === 0) return '';
  if (points.length === 1) {
    return `M ${points[0].x} ${height} L ${points[0].x} ${points[0].y} L ${points[0].x} ${height} Z`;
  }
  const line = smooth ? buildSmoothLinePath(points) : buildStraightLinePath(points);
  const first = points[0];
  const last = points[points.length - 1];
  return `${line} L ${last.x} ${height} L ${first.x} ${height} Z`;
}

/** 根据指针在容器中的横向位置，找最近的采样点索引。 */
export function findNearestIndex(positionX: number, width: number, count: number): number {
  if (count <= 0) return -1;
  if (count === 1 || width <= 0) return 0;
  const ratio = Math.min(Math.max(positionX / width, 0), 1);
  return Math.round(ratio * (count - 1));
}