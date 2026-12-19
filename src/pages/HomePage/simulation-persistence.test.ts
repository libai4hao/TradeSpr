// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { getInitialAccount } from '@/data/forex-trading';
import {
  clearSimulationSnapshot,
  loadSimulationSnapshot,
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

  it('元素带多余未知字段时仍接受（向前兼容）', () => {
    const snapshot = makeSnapshot();
    (snapshot.fx.equityCurve as unknown[]).push({ t: 1, equity: 100, futureField: 'x' });
    sessionStorage.setItem('tradespar.sim.v1', JSON.stringify(snapshot));
    expect(loadSimulationSnapshot()).not.toBeNull();
  });
});
