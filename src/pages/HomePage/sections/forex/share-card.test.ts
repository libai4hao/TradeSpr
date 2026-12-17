import { describe, expect, it } from 'vitest';
import { TIMELINES, generateReport, getInitialAccount } from '@/data/forex-trading';
import { shareCardText } from './share-card';

describe('share-card', () => {
  it('分享文案包含收益率、回撤、胜率与笔数', () => {
    const report = generateReport(
      getInitialAccount(10000),
      [],
      new Date('2026-12-17T10:00:00'),
      new Date('2026-12-17T10:30:00'),
      new Date('2026-12-10T10:00:00'),
      new Date('2026-12-17T10:00:00'),
      TIMELINES[0],
      'manual',
    );
    const text = shareCardText(report);
    expect(text).toContain('最大回撤');
    expect(text).toContain('胜率');
    expect(text).toContain('0 笔');
  });
});
