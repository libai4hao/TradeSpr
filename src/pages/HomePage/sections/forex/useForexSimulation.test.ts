// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, renderHook } from '@testing-library/react';
import {
  FOREX_PAIRS,
  TIMELINES,
  getPriceAtTimeAnchored,
  getRealRateForPair,
  getInitialAccount,
  type IAccount,
  type IPosition,
} from '@/data/forex-trading';
import { useFxRealRates, type FxRealRateAnchor } from '@/hooks/useFxRealRates';
import { useForexSimulation, type ForexSimulationProps } from './useForexSimulation';

vi.mock('@/hooks/useFxRealRates', () => ({
  useFxRealRates: vi.fn(),
}));

const DAY = 86400000;
const simTime = new Date('2026-12-10T00:00:00Z');
const timelineEndMs = new Date('2026-12-17T00:00:00Z').getTime();
const currentTimeline = TIMELINES.find((t) => t.id === 'current')!;
const eurUsd = FOREX_PAIRS.find((p) => p.symbol === 'EUR/USD')!;

const anchorRates = { usd: 7, eur: 7.8, jpy: 0.045, gbp: 9, hkd: 0.9, cny: 1, aud: 4.5, cad: 5 };
const realAnchor: FxRealRateAnchor = { rates: anchorRates, date: '2026-12-16' };

function makeProps(overrides: Partial<ForexSimulationProps> = {}): ForexSimulationProps {
  return {
    simTime,
    isRunning: false,
    timelineId: 'current',
    timelineStartMs: new Date(2024, 0, 1).getTime(),
    timelineEndMs,
    newsAnchorMs: simTime.getTime(),
    simStarted: false,
    initialBalance: 10000,
    onTimelineChange: vi.fn(),
    onStartSimulation: vi.fn(),
    onPauseSimulation: vi.fn(),
    onEndSimulation: vi.fn(),
    onInitialBalanceChange: vi.fn(),
    onSkipToEnd: vi.fn(),
    ...overrides,
  };
}

describe('useForexSimulation', () => {
  beforeEach(() => {
    vi.mocked(useFxRealRates).mockReturnValue(null);
  });

  afterEach(() => {
    cleanup();
    sessionStorage.clear();
    localStorage.clear();
    vi.clearAllMocks();
  });

  it('未开始模拟时真实锚点到达：立即把报价刷新为锚定后的真实交叉汇率', () => {
    const props = makeProps();
    const { result, rerender } = renderHook((p: ForexSimulationProps) => useForexSimulation(p), {
      initialProps: props,
    });
    const simulated = getPriceAtTimeAnchored(eurUsd, simTime, currentTimeline, null);
    expect(result.current.prices['EUR/USD']).toBe(simulated);

    vi.mocked(useFxRealRates).mockReturnValue(realAnchor);
    rerender(props);

    const anchored = getPriceAtTimeAnchored(
      eurUsd,
      simTime,
      currentTimeline,
      getRealRateForPair(eurUsd, anchorRates),
    );
    expect(anchored).not.toBe(simulated);
    expect(result.current.prices['EUR/USD']).toBe(anchored);
    expect(result.current.realAnchor).toEqual(realAnchor);
  });

  it('已开始模拟后锚点才到达：不中途改价，报价保持模拟基准', () => {
    const props = makeProps({ simStarted: true, isRunning: true });
    const { result, rerender } = renderHook((p: ForexSimulationProps) => useForexSimulation(p), {
      initialProps: props,
    });
    const simulated = getPriceAtTimeAnchored(eurUsd, simTime, currentTimeline, null);

    vi.mocked(useFxRealRates).mockReturnValue(realAnchor);
    rerender(props);

    expect(result.current.prices['EUR/USD']).toBe(simulated);

    // 关键：只测立即 rerender 会漏掉下一 tick；推进 2 秒后仍必须是模拟基准
    const t1 = new Date(simTime.getTime() + 2000);
    rerender({ ...props, simTime: t1 });
    expect(result.current.prices['EUR/USD']).toBe(
      getPriceAtTimeAnchored(eurUsd, t1, currentTimeline, null),
    );
  });

  it('历史节点 anchorEnabled=false 时不使用真实锚点', () => {
    vi.mocked(useFxRealRates).mockReturnValue(realAnchor);
    const props = makeProps({ anchorEnabled: false });
    const { result } = renderHook(() => useForexSimulation(props));

    expect(result.current.anchorEnabled).toBe(false);
    expect(result.current.prices['EUR/USD']).toBe(
      getPriceAtTimeAnchored(eurUsd, simTime, currentTimeline, null),
    );
  });

  it('开跑时冻结锚点：运行中锚点变化不改价', () => {
    vi.mocked(useFxRealRates).mockReturnValue(realAnchor);
    const props = makeProps();
    const { result, rerender } = renderHook((p: ForexSimulationProps) => useForexSimulation(p), {
      initialProps: props,
    });

    act(() => result.current.handleStartSimulation());

    const t1 = new Date(simTime.getTime() + 2000);
    const changedAnchor: FxRealRateAnchor = {
      ...realAnchor,
      rates: { ...anchorRates, eur: 9 },
    };
    vi.mocked(useFxRealRates).mockReturnValue(changedAnchor);
    rerender({ ...props, simStarted: true, isRunning: true, simTime: t1 });

    const expected = getPriceAtTimeAnchored(
      eurUsd,
      t1,
      currentTimeline,
      getRealRateForPair(eurUsd, anchorRates),
    );
    expect(result.current.prices['EUR/USD']).toBe(expected);
  });

  it('结算报告净值等于结算前展示净值（真实锚定口径）', () => {
    vi.mocked(useFxRealRates).mockReturnValue(realAnchor);
    const props = makeProps();
    const { result, rerender } = renderHook((p: ForexSimulationProps) => useForexSimulation(p), {
      initialProps: props,
    });

    act(() => result.current.handleStartSimulation());
    rerender({ ...props, simStarted: true, isRunning: true });

    act(() => {
      result.current.handleSubmitOrder({
        preventDefault: () => {},
      } as never);
    });
    expect(result.current.positions).toHaveLength(1);

    const t1 = new Date(simTime.getTime() + 2000);
    rerender({ ...props, simStarted: true, isRunning: true, simTime: t1 });
    const displayed = result.current.account.equity;

    act(() => result.current.handleEndSimulation());
    expect(result.current.currentReport?.finalEquity).toBeCloseTo(displayed, 1);
  });

  it('开始模拟（窗口内未结算）：沿用 simTime 作为起点，不重置也不通知切换时间线', () => {
    const props = makeProps();
    const { result } = renderHook(() => useForexSimulation(props));

    act(() => result.current.handleStartSimulation());

    expect(props.onStartSimulation).toHaveBeenCalledTimes(1);
    expect(vi.mocked(props.onStartSimulation).mock.calls[0][0].getTime()).toBe(simTime.getTime());
    expect(props.onTimelineChange).not.toHaveBeenCalled();
    expect('onInitialBalanceChange' in result.current).toBe(false);
  });

  it('「现在」节点停在终点后开始模拟：显式重置为「现在往前 7 天」并通知时间线', () => {
    const atEnd = new Date(timelineEndMs);
    const expectedStart = new Date(Date.now() - 7 * DAY);
    const props = makeProps({ simTime: atEnd });
    const { result } = renderHook(() => useForexSimulation(props));

    act(() => result.current.handleStartSimulation());

    expect(props.onTimelineChange).toHaveBeenCalledWith('current');
    expect(props.onStartSimulation).toHaveBeenCalledTimes(1);
    const start = vi.mocked(props.onStartSimulation).mock.calls[0][0];
    expect(Math.abs(start.getTime() - expectedStart.getTime())).toBeLessThan(2000);
    expect(result.current.prices['EUR/USD']).toBe(
      getPriceAtTimeAnchored(eurUsd, start, currentTimeline, null),
    );
  });

  it('历史时间线停在终点后开始模拟：重置为「时间线起点」', () => {
    const year2010 = TIMELINES.find((t) => t.id === 'year-2010')!;
    const startMs = new Date(2010, 0, 1).getTime();
    const endMs = startMs + year2010.durationDays * DAY;
    const props = makeProps({
      simTime: new Date(endMs),
      timelineId: 'year-2010',
      timelineStartMs: startMs,
      timelineEndMs: endMs,
    });
    const { result } = renderHook(() => useForexSimulation(props));

    act(() => result.current.handleStartSimulation());

    expect(props.onTimelineChange).toHaveBeenCalledWith('year-2010');
    expect(vi.mocked(props.onStartSimulation).mock.calls[0][0].getTime()).toBe(startMs);
  });

  it('本轮已结算后再次开始：即使 simTime 在窗口内也重置为新一轮 7 天窗口', () => {
    const props = makeProps();
    const { result } = renderHook(() => useForexSimulation(props));

    act(() => result.current.handleEndSimulation());
    expect(props.onEndSimulation).toHaveBeenCalledTimes(1);
    expect(result.current.timelineEnded).toBe(false);
    expect(result.current.reportDialogOpen).toBe(true);

    act(() => result.current.handleStartSimulation());
    expect(props.onTimelineChange).toHaveBeenCalledWith('current');
    const start = vi.mocked(props.onStartSimulation).mock.calls[0][0];
    expect(Math.abs(start.getTime() - (Date.now() - 7 * DAY))).toBeLessThan(2000);
  });

  it('已结算快照刷新恢复后再次开始：仍按新一轮重置为 7 天窗口', () => {
    sessionStorage.setItem(
      'tradespar.sim.v1',
      JSON.stringify({
        version: 1,
        savedAt: Date.now(),
        sim: {
          simTimeMs: simTime.getTime(),
          currentTimeMs: timelineEndMs,
          speed: 1,
          simStarted: false,
          settled: true,
          initialBalance: 10000,
          timeMachineId: '7d',
          timelineId: 'current',
          simStartTimeMs: null,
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
      }),
    );
    const props = makeProps();
    const { result } = renderHook(() => useForexSimulation(props));
    expect(result.current.settlementStartedRef.current).toBe(true);

    act(() => result.current.handleStartSimulation());

    expect(props.onTimelineChange).toHaveBeenCalledWith('current');
    const start = vi.mocked(props.onStartSimulation).mock.calls[0][0];
    expect(Math.abs(start.getTime() - (Date.now() - 7 * DAY))).toBeLessThan(2000);
  });

  it('战报跨会话持久化：结束模拟后写入 localStorage，关闭会话后重新挂载仍保留', () => {
    const first = renderHook(() => useForexSimulation(makeProps()));
    act(() => first.result.current.handleEndSimulation());
    const reportId = first.result.current.currentReport?.id;
    expect(reportId).toBeTruthy();
    first.unmount();

    // 模拟关闭标签页：sessionStorage 清空，只有 localStorage 保留战报历史
    sessionStorage.clear();
    const second = renderHook(() => useForexSimulation(makeProps()));
    expect(second.result.current.reports.map((r) => r.id)).toContain(reportId);
  });

  describe('平仓账本（快照恢复的持仓）', () => {
    const price = getPriceAtTimeAnchored(eurUsd, simTime, currentTimeline, null);

    function makePosition(id: string, amount: number): IPosition {
      return {
        id,
        pair: eurUsd,
        direction: 'buy',
        amount,
        openPrice: price,
        currentPrice: price,
        openTime: '2026-12-10 00:00:00',
        floatingPnL: 0,
      };
    }

    function seedSnapshot(positions: IPosition[]): void {
      const account: IAccount = { ...getInitialAccount(10000), debt: 0 };
      sessionStorage.setItem(
        'tradespar.sim.v1',
        JSON.stringify({
          version: 1,
          savedAt: Date.now(),
          sim: {
            simTimeMs: simTime.getTime(),
            currentTimeMs: simTime.getTime(),
            speed: 60,
            simStarted: true,
            initialBalance: 10000,
            timeMachineId: '7d',
            timelineId: 'current',
            simStartTimeMs: simTime.getTime(),
          },
          fx: {
            account,
            positions,
            history: [],
            loans: [],
            equityEvents: [],
            reports: [],
            frozenAnchor: null,
            equityCurve: [],
          },
        }),
      );
    }

    it('全部平仓：清空持仓、写入历史、浮动盈亏归零', () => {
      seedSnapshot([makePosition('p1', 1), makePosition('p2', 2)]);
      const props = makeProps({ simStarted: true });
      const { result } = renderHook(() => useForexSimulation(props));
      expect(result.current.positions).toHaveLength(2);

      act(() => result.current.handleAllInSell());

      expect(result.current.positions).toHaveLength(0);
      expect(result.current.history).toHaveLength(2);
      expect(result.current.account.floatingPnL).toBe(0);
      expect(result.current.account.balance).toBe(10000);
    });

    it('单笔平仓：只移除目标持仓并只记一笔历史', () => {
      seedSnapshot([makePosition('p1', 1), makePosition('p2', 2)]);
      const props = makeProps({ simStarted: true });
      const { result } = renderHook(() => useForexSimulation(props));

      act(() => result.current.handleClosePosition('p1'));

      expect(result.current.positions.map((p) => p.id)).toEqual(['p2']);
      expect(result.current.history).toHaveLength(1);
      expect(result.current.history[0].id).toBe('p1');
      expect(result.current.account.balance).toBe(10000);
    });

    it('全部平仓（非零盈亏）：余额与历史 pnl 由同一次结算得出', () => {
      const open = +(price * 0.98).toFixed(6);
      const p1 = { ...makePosition('p1', 1000), openPrice: open, currentPrice: price };
      const p2 = { ...makePosition('p2', 2000), openPrice: open, currentPrice: price };
      seedSnapshot([p1, p2]);
      const props = makeProps({ simStarted: true });
      const { result } = renderHook(() => useForexSimulation(props));

      act(() => result.current.handleAllInSell());

      const historyPnl = +result.current.history
        .reduce((total, trade) => total + trade.pnl, 0)
        .toFixed(2);
      expect(historyPnl).toBeGreaterThan(0);
      expect(result.current.account.balance - 10000).toBeCloseTo(historyPnl, 1);
      expect(result.current.account.realizedPnL).toBeCloseTo(historyPnl, 1);
    });

    it('单笔平仓（非零盈亏）：余额变化等于该笔历史 pnl', () => {
      const open = +(price * 1.02).toFixed(6);
      const p1 = { ...makePosition('p1', 1500), openPrice: open, currentPrice: price };
      seedSnapshot([p1, makePosition('p2', 2)]);
      const props = makeProps({ simStarted: true });
      const { result } = renderHook(() => useForexSimulation(props));

      act(() => result.current.handleClosePosition('p1'));

      expect(result.current.history[0].pnl).toBeLessThan(0);
      expect(result.current.account.balance - 10000).toBeCloseTo(
        result.current.history[0].pnl,
        1,
      );
    });
  });
});
