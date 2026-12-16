import { describe, expect, it } from 'vitest';
import { formatAnimatedValue } from './animated-number';

describe('formatAnimatedValue', () => {
  it('将趋近于零的负数归零，避免显示 -0 / -0.00', () => {
    expect(formatAnimatedValue(-0.3, 0)).toBe('0');
    expect(formatAnimatedValue(-0.004, 2)).toBe('0.00');
  });

  it('保留有效负数并支持千分位与小数位格式化', () => {
    expect(formatAnimatedValue(-1.2, 1)).toBe('-1.2');
    expect(formatAnimatedValue(1234.5, 2)).toBe('1,234.50');
  });
});