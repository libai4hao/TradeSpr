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

type UnknownRecord = Record<string, unknown>;

const ACCOUNT_NUMBER_KEYS = [
  'initialBalance',
  'balance',
  'equity',
  'debt',
  'realizedPnL',
  'floatingPnL',
] as const;

const ARRAY_KEYS = [
  'positions',
  'history',
  'loans',
  'equityEvents',
  'reports',
  'equityCurve',
] as const;

function isRecord(value: unknown): value is UnknownRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isValidAccount(value: unknown): value is IAccount {
  if (!isRecord(value) || typeof value.currency !== 'string') return false;
  return ACCOUNT_NUMBER_KEYS.every((key) => isFiniteNumber(value[key]));
}

function isValidAnchor(value: unknown): value is FxRealRateAnchor | null {
  if (value === null) return true;
  if (!isRecord(value) || typeof value.date !== 'string' || !isRecord(value.rates)) return false;
  return Object.values(value.rates).every(isFiniteNumber);
}

/** 快照形状校验：损坏/旧格式数据直接丢弃，避免 Invalid Date 或数组读取崩溃。 */
function isValidSnapshot(data: Partial<PersistedSimulation>): data is PersistedSimulation {
  if (data.version !== VERSION || !isRecord(data.sim) || !isRecord(data.fx)) return false;

  const sim = data.sim;
  if (
    !isFiniteNumber(sim.simTimeMs) ||
    !isFiniteNumber(sim.currentTimeMs) ||
    !isFiniteNumber(sim.speed) ||
    typeof sim.simStarted !== 'boolean' ||
    !isFiniteNumber(sim.initialBalance) ||
    typeof sim.timeMachineId !== 'string' ||
    typeof sim.timelineId !== 'string'
  ) {
    return false;
  }
  if (sim.simStartTimeMs !== null && !isFiniteNumber(sim.simStartTimeMs)) return false;

  const fx = data.fx;
  if (!isValidAccount(fx.account)) return false;
  if (!ARRAY_KEYS.every((key) => Array.isArray(fx[key]))) return false;
  return isValidAnchor(fx.frozenAnchor);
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
    return isValidSnapshot(data) ? data : null;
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
