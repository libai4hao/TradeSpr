import { describe, expect, it } from 'vitest';
import { formatSimDate, formatSimTime } from './home-time';

describe('home-time formatters', () => {
  it('formatSimDate 输出点分年份与补零月日', () => {
    expect(formatSimDate(new Date(2026, 0, 5))).toBe('2026.01.05');
    expect(formatSimDate(new Date(2026, 11, 17))).toBe('2026.12.17');
  });

  it('formatSimTime 输出补零的 24 小时时间', () => {
    expect(formatSimTime(new Date(2026, 0, 5, 9, 7))).toBe('09:07');
    expect(formatSimTime(new Date(2026, 0, 5, 22, 4))).toBe('22:04');
  });
});