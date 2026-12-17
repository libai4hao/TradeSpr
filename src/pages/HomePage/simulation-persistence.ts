import type {
  EquityPoint,
  IAccount,
  IClosedTrade,
  IEquityEvent,
  ILoan,
  IPosition,
  ISimulationReport,
} from '@/data/forex-trading';
import type { FxRealRateAnchor } from '@/hooks/useFxRealRates';

const STORAGE_KEY = 'tradespar.sim.v1';
const VERSION = 1;

export interface PersistedSimulation {
  version: 1;
  savedAt: number;
  sim: {
    simTimeMs: number;
    currentTimeMs: number;
    speed: number;
    simStarted: boolean;
    initialBalance: number;
    timeMachineId: string;
    timelineId: string;
    simStartTimeMs: number | null;
  };
  fx: {
    account: IAccount;
    positions: IPosition[];
    history: IClosedTrade[];
    loans: ILoan[];
    equityEvents: IEquityEvent[];
    reports: ISimulationReport[];
    frozenAnchor: FxRealRateAnchor | null;
    equityCurve: EquityPoint[];
  };
}

function getStorage(): Storage | null {
  try {
    if (typeof sessionStorage === 'undefined') return null;
    return sessionStorage;
  } catch {
    return null;
  }
}

/** 读取上一局快照；版本不匹配/解析失败时返回 null，不阻塞页面。 */
export function loadSimulationSnapshot(): PersistedSimulation | null {
  const storage = getStorage();
  if (!storage) return null;
  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw) as Partial<PersistedSimulation>;
    if (data.version !== VERSION || !data.sim || !data.fx) return null;
    return data as PersistedSimulation;
  } catch {
    return null;
  }
}

/** 保存快照；quota/iframe 禁用 storage 时静默降级为仅内存。 */
export function saveSimulationSnapshot(snapshot: PersistedSimulation): void {
  const storage = getStorage();
  if (!storage) return;
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(snapshot));
  } catch {
    // quota exceeded / storage disabled：不阻塞模拟
  }
}

export function clearSimulationSnapshot(): void {
  const storage = getStorage();
  if (!storage) return;
  try {
    storage.removeItem(STORAGE_KEY);
  } catch {
    // ignore
  }
}
