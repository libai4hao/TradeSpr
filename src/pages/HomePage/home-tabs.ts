import { ArrowRightLeft, Gem, LineChart, Sun } from 'lucide-react';

export type TabId = 'weather' | 'exchange' | 'gold' | 'forex';

export const TABS: { id: TabId; label: string; icon: typeof Sun }[] = [
  { id: 'weather', label: '天气', icon: Sun },
  { id: 'exchange', label: '汇率', icon: ArrowRightLeft },
  { id: 'gold', label: '黄金', icon: Gem },
  { id: 'forex', label: 'FX 模拟', icon: LineChart },
];