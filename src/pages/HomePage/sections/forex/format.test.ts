import { describe, expect, it } from 'vitest';
import {
  formatDateTime,
  formatSignedPct,
  formatSignedUsd,
  pnlTone,
  signedPrefix,
} from './format';

describe('forex format helpers', () => {
  it('formatDateTime 补零并输出本地时间', () => {
    expect(formatDateTime(new Date(2026, 0, 5, 9, 7))).toBe('2026/01/05 09:07');
  });

  it('signedPrefix 按显示精度取符号，避免舍入成 -0', () => {
    expect(signedPrefix(0, 2)).toBe('');
    expect(signedPrefix(-0.0001, 2)).toBe('');
    expect(signedPrefix(0.004, 2)).toBe('');
    expect(signedPrefix(0.005, 2)).toBe('+');
    expect(signedPrefix(-0.01, 2)).toBe('-');
  });

  it('formatSignedUsd 统一盈亏格式且 0 不带符号', () => {
    expect(formatSignedUsd(0)).toBe('$0.00');
    expect(formatSignedUsd(12.3)).toBe('+$12.30');
    expect(formatSignedUsd(-12.345)).toBe('-$12.35');
    expect(formatSignedUsd(123.456, 0)).toBe('+$123');
  });

  it('formatSignedPct 统一百分比格式', () => {
    expect(formatSignedPct(0)).toBe('0.00%');
    expect(formatSignedPct(-0.0001)).toBe('0.00%');
    expect(formatSignedPct(1.2)).toBe('+1.20%');
    expect(formatSignedPct(-3.456)).toBe('-3.46%');
  });

  it('pnlTone 涨红跌绿、0 走中性灰', () => {
    expect(pnlTone(0.01)).toBe('text-rose-300');
    expect(pnlTone(0)).toBe('text-muted-foreground');
    expect(pnlTone(-0.01)).toBe('text-emerald-300');
  });
});