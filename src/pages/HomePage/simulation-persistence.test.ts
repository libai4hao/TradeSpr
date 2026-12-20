// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { FOREX_PAIRS, TIMELINES, generateReport, getInitialAccount } from '@/data/forex-trading';
import {
  clearSimulationSnapshot,
  loadPersistedReports,
  loadSimulationSnapshot,
  mergeReports,
  savePersistedReports,
  saveSimulationSnapshot,
  type PersistedSimulation,
} from './simulation-persistence';

function makeSnapshot(): PersistedSimulation {
  return {
    version: 1,
    savedAt: Date.now(),
    sim: {
      simTimeMs: new Date('2026-12-10T00:00:00Z').getTime(),
      currentTimeMs: new Date('2026-12-17T00:00:00Z').getTime(),
      speed: 60,
      simStarted: true,
      initialBalance: 10000,
      timeMachineId: '7d',
      timelineId: 'current',
      simStartTimeMs: new Date('2026-12-10T00:00:00Z').getTime(),
    },
    fx: {
      account: getInitialAccount(10000),
      positions: [],
      history: [],
      loans: [],
      equityEvents: [],
      reports: [],
      frozenAnchor: null,
      equityCurve: [],
    },
  };
}

describe('simulation persistence', () => {
  beforeEach(() => {
    sessionStorage.clear();
    localStorage.clear();
  });

  it('保存后可读回同一局快照', () => {
    const snapshot = makeSnapshot();
    saveSimulationSnapshot(snapshot);

    const loaded = loadSimulationSnapshot();
    expect(loaded?.sim.simStarted).toBe(true);
    expect(loaded?.sim.speed).toBe(60);
    expect(loaded?.fx.account.balance).toBe(10000);
  });

  it('版本不匹配时丢弃，不阻塞页面', () => {
    sessionStorage.setItem('tradespar.sim.v1', JSON.stringify({ version: 2 }));
    expect(loadSimulationSnapshot()).toBeNull();
  });

  it('损坏 JSON 时丢弃', () => {
    sessionStorage.setItem('tradespar.sim.v1', '{');
    expect(loadSimulationSnapshot()).toBeNull();
  });

  it('simTimeMs 非有限数字时丢弃', () => {
    const snapshot = makeSnapshot();
    (snapshot.sim as { simTimeMs: unknown }).simTimeMs = '2026-12-10';
    sessionStorage.setItem('tradespar.sim.v1', JSON.stringify(snapshot));
    expect(loadSimulationSnapshot()).toBeNull();
  });

  it('currentTimeMs 为 NaN 时丢弃（JSON 序列化为 null）', () => {
    const snapshot = makeSnapshot();
    (snapshot.sim as { currentTimeMs: unknown }).currentTimeMs = Number.NaN;
    sessionStorage.setItem('tradespar.sim.v1', JSON.stringify(snapshot));
    expect(loadSimulationSnapshot()).toBeNull();
  });

  it('positions 不是数组时丢弃', () => {
    const snapshot = makeSnapshot();
    (snapshot.fx as { positions: unknown }).positions = null;
    sessionStorage.setItem('tradespar.sim.v1', JSON.stringify(snapshot));
    expect(loadSimulationSnapshot()).toBeNull();
  });

  it('account 缺少数值字段时丢弃', () => {
    const snapshot = makeSnapshot();
    (snapshot.fx.account as unknown as { balance?: unknown }).balance = undefined;
    sessionStorage.setItem('tradespar.sim.v1', JSON.stringify(snapshot));
    expect(loadSimulationSnapshot()).toBeNull();
  });

  it('frozenAnchor 形状非法时丢弃', () => {
    const snapshot = makeSnapshot();
    (snapshot.fx as { frozenAnchor: unknown }).frozenAnchor = {
      date: '2026-12-16',
      rates: { usd: 'bad' },
    };
    sessionStorage.setItem('tradespar.sim.v1', JSON.stringify(snapshot));
    expect(loadSimulationSnapshot()).toBeNull();
  });

  it('clear 后不再恢复', () => {
    saveSimulationSnapshot(makeSnapshot());
    clearSimulationSnapshot();
    expect(loadSimulationSnapshot()).toBeNull();
  });

  it('positions 元素缺字段时丢弃', () => {
    const snapshot = makeSnapshot();
    snapshot.fx.positions = [{ id: 'p1' } as never];
    sessionStorage.setItem('tradespar.sim.v1', JSON.stringify(snapshot));
    expect(loadSimulationSnapshot()).toBeNull();
  });

  it('equityCurve 元素 t 非数字时丢弃', () => {
    const snapshot = makeSnapshot();
    (snapshot.fx.equityCurve as unknown[]).push({ t: 'x', equity: 1 });
    sessionStorage.setItem('tradespar.sim.v1', JSON.stringify(snapshot));
    expect(loadSimulationSnapshot()).toBeNull();
  });

  it('loans 元素 principal 非数字时丢弃', () => {
    const snapshot = makeSnapshot();
    (snapshot.fx.loans as unknown[]).push({
      id: 'l',
      principal: 'a',
      rate: 0.08,
      totalRepay: 1,
      borrowedTime: 'x',
    });
    sessionStorage.setItem('tradespar.sim.v1', JSON.stringify(snapshot));
    expect(loadSimulationSnapshot()).toBeNull();
  });

  it('positions 元素为 null 时丢弃', () => {
    const snapshot = makeSnapshot();
    (snapshot.fx.positions as unknown[]).push(null);
    sessionStorage.setItem('tradespar.sim.v1', JSON.stringify(snapshot));
    expect(loadSimulationSnapshot()).toBeNull();
  });

  it('history 元素缺少 closeTime 时丢弃', () => {
    const snapshot = makeSnapshot();
    (snapshot.fx.history as unknown[]).push({
      id: 'h1',
      pair: { symbol: 'EUR/USD', base: 'EUR', quote: 'USD', name: '欧元/美元', basePrice: 1.08, pip: 0.0001 },
      direction: 'buy',
      amount: 1,
      openPrice: 1.08,
      closePrice: 1.09,
      pnl: 1,
      openTime: '2026-12-10 00:00:00',
    });
    sessionStorage.setItem('tradespar.sim.v1', JSON.stringify(snapshot));
    expect(loadSimulationSnapshot()).toBeNull();
  });

  it('reports 元素缺少 simEndTime 时丢弃（ForexRows 会读取并 split）', () => {
    const snapshot = makeSnapshot();
    const openTime = '2026-12-10 00:00:00';
    const report = generateReport(
      snapshot.fx.account,
      [],
      new Date(openTime),
      new Date(openTime),
      new Date(openTime),
      new Date(openTime),
      TIMELINES[0],
      'manual',
    );
    const broken = { ...report } as Record<string, unknown>;
    delete broken.simEndTime;
    (snapshot.fx.reports as unknown[]).push(broken);
    sessionStorage.setItem('tradespar.sim.v1', JSON.stringify(snapshot));
    expect(loadSimulationSnapshot()).toBeNull();
  });

  it('reports 元素缺少 winRate 时丢弃（ForexRows 详情会调用 winRate.toFixed）', () => {
    const snapshot = makeSnapshot();
    const openTime = '2026-12-10 00:00:00';
    const report = generateReport(
      snapshot.fx.account,
      [],
      new Date(openTime),
      new Date(openTime),
      new Date(openTime),
      new Date(openTime),
      TIMELINES[0],
      'manual',
    );
    const broken = { ...report } as Record<string, unknown>;
    delete broken.winRate;
    (snapshot.fx.reports as unknown[]).push(broken);
    sessionStorage.setItem('tradespar.sim.v1', JSON.stringify(snapshot));
    expect(loadSimulationSnapshot()).toBeNull();
  });

  it('reports 元素 totalTrades 为字符串时丢弃', () => {
    const snapshot = makeSnapshot();
    const openTime = '2026-12-10 00:00:00';
    const report = generateReport(
      snapshot.fx.account,
      [],
      new Date(openTime),
      new Date(openTime),
      new Date(openTime),
      new Date(openTime),
      TIMELINES[0],
      'manual',
    );
    const broken = { ...report, totalTrades: '3' } as unknown;
    (snapshot.fx.reports as unknown[]).push(broken);
    sessionStorage.setItem('tradespar.sim.v1', JSON.stringify(snapshot));
    expect(loadSimulationSnapshot()).toBeNull();
  });

  it('sim.settled 为 true 时保留，旧快照缺省该字段仍接受', () => {
    const legacy = makeSnapshot();
    sessionStorage.setItem('tradespar.sim.v1', JSON.stringify(legacy));
    expect(loadSimulationSnapshot()).not.toBeNull();

    const settled = { ...makeSnapshot(), sim: { ...makeSnapshot().sim, settled: true } };
    saveSimulationSnapshot(settled);
    expect(loadSimulationSnapshot()?.sim.settled).toBe(true);
  });

  it('sim.settled 非布尔时丢弃', () => {
    const broken = { ...makeSnapshot(), sim: { ...makeSnapshot().sim, settled: 'yes' } };
    sessionStorage.setItem('tradespar.sim.v1', JSON.stringify(broken));
    expect(loadSimulationSnapshot()).toBeNull();
  });

  it('元素带多余未知字段时仍接受（向前兼容）', () => {
    const snapshot = makeSnapshot();
    (snapshot.fx.equityCurve as unknown[]).push({ t: 1, equity: 100, futureField: 'x' });
    sessionStorage.setItem('tradespar.sim.v1', JSON.stringify(snapshot));
    expect(loadSimulationSnapshot()).not.toBeNull();
  });

  it('各类数组都带一条真实元素时，整份快照应被接受（不误拒合法数据）', () => {
    const snapshot = makeSnapshot();
    const pair = FOREX_PAIRS[0];
    const openTime = '2026-12-10 00:00:00';
    snapshot.fx.positions.push({
      id: 'p1',
      pair,
      direction: 'buy',
      amount: 1,
      openPrice: pair.basePrice,
      currentPrice: pair.basePrice,
      openTime,
      floatingPnL: 0,
    });
    snapshot.fx.history.push({
      id: 'h1',
      pair,
      direction: 'sell',
      amount: 1,
      openPrice: pair.basePrice,
      closePrice: pair.basePrice,
      pnl: 0,
      openTime,
      closeTime: openTime,
    });
    snapshot.fx.loans.push({ id: 'l1', principal: 100, rate: 0.08, totalRepay: 108, borrowedTime: openTime });
    snapshot.fx.equityEvents.push({ time: openTime, amount: 100 });
    snapshot.fx.reports.push(
      generateReport(
        snapshot.fx.account,
        [],
        new Date(openTime),
        new Date(openTime),
        new Date(openTime),
        new Date(openTime),
        TIMELINES[0],
        'manual',
      ),
    );
    snapshot.fx.equityCurve.push({ t: 1, equity: 10000 });
    sessionStorage.setItem('tradespar.sim.v1', JSON.stringify(snapshot));

    const loaded = loadSimulationSnapshot();
    expect(loaded).not.toBeNull();
    expect(loaded?.fx.positions).toHaveLength(1);
    expect(loaded?.fx.history).toHaveLength(1);
    expect(loaded?.fx.reports[0].reason).toBe('manual');
  });

  describe('战报跨会话持久化（localStorage）', () => {
    const openTime = '2026-12-10 00:00:00';
    function makeReport(id: string) {
      const base = generateReport(
        getInitialAccount(10000),
        [],
        new Date(openTime),
        new Date(openTime),
        new Date(openTime),
        new Date(openTime),
        TIMELINES[0],
        'manual',
      );
      return { ...base, id };
    }

    it('保存后可读回，不依赖 sessionStorage 快照', () => {
      const report = makeReport('report-1');
      savePersistedReports([report]);
      sessionStorage.clear();
      expect(loadPersistedReports()).toEqual([report]);
    });

    it('损坏 JSON / 非数组时返回空数组，非法元素被过滤', () => {
      localStorage.setItem('tradespar.reports.v1', '{');
      expect(loadPersistedReports()).toEqual([]);
      localStorage.setItem('tradespar.reports.v1', JSON.stringify({ a: 1 }));
      expect(loadPersistedReports()).toEqual([]);

      const good = makeReport('report-1');
      const bad = { ...makeReport('report-2'), winRate: 'x' };
      localStorage.setItem('tradespar.reports.v1', JSON.stringify([bad, good]));
      expect(loadPersistedReports().map((r) => r.id)).toEqual(['report-1']);
    });

    it('mergeReports 按 id 去重并保留先出现的顺序（最新在前）', () => {
      const a = makeReport('report-1');
      const b = makeReport('report-2');
      const c = makeReport('report-3');
      expect(mergeReports([a, b], [b, c]).map((r) => r.id)).toEqual([
        'report-1',
        'report-2',
        'report-3',
      ]);
    });
  });
});
