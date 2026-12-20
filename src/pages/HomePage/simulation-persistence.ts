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
    /** 本轮是否已结算（手动结束 / 爆仓 / 到达终点）；刷新后仍应把再次开始视为新一轮 */
    settled?: boolean;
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

function isValidPair(value: unknown): boolean {
  if (!isRecord(value)) return false;
  return (
    typeof value.symbol === 'string' &&
    typeof value.base === 'string' &&
    typeof value.quote === 'string' &&
    typeof value.name === 'string' &&
    isFiniteNumber(value.basePrice) &&
    isFiniteNumber(value.pip)
  );
}

function isValidPosition(value: unknown): boolean {
  if (!isRecord(value)) return false;
  return (
    typeof value.id === 'string' &&
    isValidPair(value.pair) &&
    (value.direction === 'buy' || value.direction === 'sell') &&
    isFiniteNumber(value.amount) &&
    isFiniteNumber(value.openPrice) &&
    isFiniteNumber(value.currentPrice) &&
    typeof value.openTime === 'string' &&
    isFiniteNumber(value.floatingPnL)
  );
}

function isValidClosedTrade(value: unknown): boolean {
  if (!isRecord(value)) return false;
  return (
    typeof value.id === 'string' &&
    isValidPair(value.pair) &&
    (value.direction === 'buy' || value.direction === 'sell') &&
    isFiniteNumber(value.amount) &&
    isFiniteNumber(value.openPrice) &&
    isFiniteNumber(value.closePrice) &&
    isFiniteNumber(value.pnl) &&
    typeof value.openTime === 'string' &&
    typeof value.closeTime === 'string'
  );
}

function isValidLoan(value: unknown): boolean {
  if (!isRecord(value)) return false;
  return (
    typeof value.id === 'string' &&
    isFiniteNumber(value.principal) &&
    isFiniteNumber(value.rate) &&
    isFiniteNumber(value.totalRepay) &&
    typeof value.borrowedTime === 'string'
  );
}

function isValidEquityEvent(value: unknown): boolean {
  if (!isRecord(value)) return false;
  return typeof value.time === 'string' && isFiniteNumber(value.amount);
}

function isValidEquityPoint(value: unknown): boolean {
  if (!isRecord(value)) return false;
  return isFiniteNumber(value.t) && isFiniteNumber(value.equity);
}

function isValidReport(value: unknown): boolean {
  if (!isRecord(value)) return false;
  return (
    typeof value.id === 'string' &&
    typeof value.startTime === 'string' &&
    typeof value.endTime === 'string' &&
    typeof value.simStartTime === 'string' &&
    typeof value.simEndTime === 'string' &&
    typeof value.timeline === 'string' &&
    isFiniteNumber(value.initialBalance) &&
    isFiniteNumber(value.finalBalance) &&
    isFiniteNumber(value.finalEquity) &&
    isFiniteNumber(value.totalPnL) &&
    isFiniteNumber(value.totalReturn) &&
    isFiniteNumber(value.totalTrades) &&
    isFiniteNumber(value.winningTrades) &&
    isFiniteNumber(value.losingTrades) &&
    isFiniteNumber(value.winRate) &&
    isFiniteNumber(value.maxDrawdown) &&
    (value.reason === 'manual' || value.reason === 'margin_call' || value.reason === 'timeline_end')
  );
}

/** 每个数组字段的元素级校验：损坏元素会让下游算出 NaN，必须整份丢弃。 */
const ARRAY_VALIDATORS: Record<(typeof ARRAY_KEYS)[number], (value: unknown) => boolean> = {
  positions: isValidPosition,
  history: isValidClosedTrade,
  loans: isValidLoan,
  equityEvents: isValidEquityEvent,
  reports: isValidReport,
  equityCurve: isValidEquityPoint,
};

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
  if (sim.settled !== undefined && typeof sim.settled !== 'boolean') return false;

  const fx = data.fx;
  if (!isValidAccount(fx.account)) return false;
  if (
    !ARRAY_KEYS.every(
      (key) => Array.isArray(fx[key]) && fx[key].every(ARRAY_VALIDATORS[key]),
    )
  ) {
    return false;
  }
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

const REPORTS_STORAGE_KEY = 'tradespar.reports.v1';
const MAX_PERSISTED_REPORTS = 50;

function getReportStorage(): Storage | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    return localStorage;
  } catch {
    return null;
  }
}

/** 合并多份战报列表：按 id 去重并保留先出现的顺序（最新在前），最多保留 50 份。 */
export function mergeReports(
  ...lists: readonly (readonly ISimulationReport[])[]
): ISimulationReport[] {
  const seen = new Set<string>();
  const merged: ISimulationReport[] = [];
  for (const list of lists) {
    for (const report of list) {
      if (seen.has(report.id)) continue;
      seen.add(report.id);
      merged.push(report);
    }
  }
  return merged.slice(0, MAX_PERSISTED_REPORTS);
}

/** 读取跨会话保存的战报历史；解析失败/损坏元素直接过滤，不阻塞页面。 */
export function loadPersistedReports(): ISimulationReport[] {
  const storage = getReportStorage();
  if (!storage) return [];
  try {
    const raw = storage.getItem(REPORTS_STORAGE_KEY);
    if (!raw) return [];
    const data: unknown = JSON.parse(raw);
    if (!Array.isArray(data)) return [];
    return mergeReports(data.filter((item) => isValidReport(item)));
  } catch {
    return [];
  }
}

/** 保存战报历史（localStorage，关页后仍保留）；quota/隐私模式禁用时静默降级。 */
export function savePersistedReports(reports: readonly ISimulationReport[]): void {
  const storage = getReportStorage();
  if (!storage) return;
  try {
    storage.setItem(
      REPORTS_STORAGE_KEY,
      JSON.stringify(reports.slice(0, MAX_PERSISTED_REPORTS)),
    );
  } catch {
    // quota exceeded / storage disabled：不阻塞模拟
  }
}
