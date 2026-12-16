import { describe, expect, it } from 'vitest';
import {
  buildAreaPath,
  buildSmoothLinePath,
  buildStraightLinePath,
  buildTrendPoints,
  findNearestIndex,
} from './trend-geometry';

describe('trend-geometry', () => {
  it('空数据返回空路径，单点落在水平中心', () => {
    expect(buildTrendPoints([], 60)).toEqual([]);
    expect(buildSmoothLinePath([])).toBe('');
    expect(buildAreaPath([], 60)).toBe('');
    const [point] = buildTrendPoints([10], 60);
    expect(point.x).toBe(50);
    expect(point.y).toBe(32);
  });

  it('平坦序列居中显示，极值映射到顶部与底部', () => {
    const flat = buildTrendPoints([5, 5, 5], 60);
    expect(flat.every((p) => p.y === 32)).toBe(true);

    const range = buildTrendPoints([10, 20], 60);
    expect(range[0].y).toBe(60);
    expect(range[1].y).toBe(4);
    expect(range[0].x).toBe(0);
    expect(range[1].x).toBe(100);
  });

  it('生成平滑折线与闭合面积路径', () => {
    const points = buildTrendPoints([10, 20, 15], 60);
    const line = buildSmoothLinePath(points);
    expect(line.startsWith('M 0 60')).toBe(true);
    expect(line).toContain(' C ');
    expect(line.endsWith('100 32')).toBe(true);

    const area = buildAreaPath(points, 60);
    expect(area.startsWith(line)).toBe(true);
    expect(area.endsWith('L 0 60 Z')).toBe(true);
  });

  it('直连折线不做平滑：逐点 L 连接，area 同样逐点闭合', () => {
    const points = buildTrendPoints([10, 20, 15], 60);
    const straight = buildStraightLinePath(points);
    expect(straight).toBe('M 0 60 L 50 4 L 100 32');
    expect(straight).not.toContain(' C ');

    const area = buildAreaPath(points, 60, false);
    expect(area.startsWith(straight)).toBe(true);
    expect(area.endsWith('L 0 60 Z')).toBe(true);
    expect(buildStraightLinePath([])).toBe('');
    expect(buildStraightLinePath(buildTrendPoints([10], 60))).toBe('M 50 32');
  });

  it('按横向比例定位最近采样点并做边界钳制', () => {
    expect(findNearestIndex(0, 200, 5)).toBe(0);
    expect(findNearestIndex(100, 200, 5)).toBe(2);
    expect(findNearestIndex(999, 200, 5)).toBe(4);
    expect(findNearestIndex(-50, 200, 5)).toBe(0);
    expect(findNearestIndex(10, 0, 3)).toBe(0);
    expect(findNearestIndex(10, 100, 0)).toBe(-1);
  });
});