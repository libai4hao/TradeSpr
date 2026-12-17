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

  it('clear 后不再恢复', () => {
    saveSimulationSnapshot(makeSnapshot());
    clearSimulationSnapshot();
    expect(loadSimulationSnapshot()).toBeNull();
  });
});
