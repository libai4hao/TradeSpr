import { useState, useEffect, useRef, useCallback } from 'react';
import {
  FOREX_PAIRS,
  TIMELINES,
  getPriceAtTimeAnchored,
  getRealRateForPair,
  type IForexPair,
  type ITimeline,
} from '@/data/forex-trading';
import { useFxRealRates, type FxRealRateAnchor } from '@/hooks/useFxRealRates';
import type { PersistedSimulation } from '../../simulation-persistence';

interface UseForexMarketArgs {
  simTime: Date;
  timelineId: string;
  timeline: ITimeline;
  anchorEnabled: boolean;
  simStarted: boolean;
  restored: PersistedSimulation | null;
}

/**
 * 行情与真实汇率锚点：报价快照、统一取价入口、tick 推进、锚点冻结。
 * 只关心「价格是多少」，不碰账户与订单。
 */
export function useForexMarket({
  simTime,
  timelineId,
  timeline,
  anchorEnabled,
  simStarted,
  restored,
}: UseForexMarketArgs) {
  const restoredFx = restored?.fx;

  // FX 模拟「当前时间线」锚定真实汇率快照；历史时间线保持模拟基准
  const realAnchor = useFxRealRates(timelineId === 'current' && anchorEnabled);
  const realAnchorRef = useRef(realAnchor);
  useEffect(() => {
    realAnchorRef.current = realAnchor;
  }, [realAnchor]);

  // 开跑时冻结锚点：运行中不再跟随 realAnchor 变化，避免持仓报价在下一 tick 被重锚
  const [frozenAnchor, setFrozenAnchor] = useState<FxRealRateAnchor | null>(
    () => restoredFx?.frozenAnchor ?? null,
  );
  const frozenAnchorRef = useRef<FxRealRateAnchor | null>(null);
  const simStartedRef = useRef(simStarted);
  const anchorEnabledRef = useRef(anchorEnabled);
  useEffect(() => {
    frozenAnchorRef.current = frozenAnchor;
  }, [frozenAnchor]);
  useEffect(() => {
    simStartedRef.current = simStarted;
  }, [simStarted]);
  useEffect(() => {
    anchorEnabledRef.current = anchorEnabled;
  }, [anchorEnabled]);

  /** 统一取价入口：未开跑用实时锚点，开跑后用冻结锚点；历史时间线用模拟基准 */
  const priceAt = useCallback((pair: IForexPair, time: Date, tl: ITimeline) => {
    const anchor = tl.id === 'current' && anchorEnabledRef.current
      ? (simStartedRef.current ? frozenAnchorRef.current : realAnchorRef.current)
      : null;
    const realRate = anchor ? getRealRateForPair(pair, anchor.rates) : null;
    return getPriceAtTimeAnchored(pair, time, tl, realRate);
  }, []);

  const [prices, setPrices] = useState<Record<string, number>>(() => {
    const init: Record<string, number> = {};
    const tl = TIMELINES.find((t) => t.id === timelineId) ?? TIMELINES[0];
    const restoredAnchor = restored?.sim?.simStarted ? restoredFx?.frozenAnchor : null;
    FOREX_PAIRS.forEach((p) => {
      const realRate = restoredAnchor ? getRealRateForPair(p, restoredAnchor.rates) : null;
      init[p.symbol] = getPriceAtTimeAnchored(p, simTime, tl, realRate);
    });
    return init;
  });
  const lastTickRef = useRef<number>(simTime.getTime());

  // 真实汇率锚点到达后，同步刷新未开始模拟时的当前报价与走势
  /* eslint-disable react-hooks/set-state-in-effect -- 外部真实锚点到达后同步当前时间线报价。 */
  useEffect(() => {
    if (!anchorEnabled || !realAnchor || timelineId !== 'current' || simStarted) return;
    const init: Record<string, number> = {};
    FOREX_PAIRS.forEach((p) => {
      init[p.symbol] = getPriceAtTimeAnchored(
        p,
        simTime,
        timeline,
        getRealRateForPair(p, realAnchor.rates),
      );
    });
    lastTickRef.current = simTime.getTime();
    setPrices(init);
  }, [realAnchor, timelineId, simStarted]); // eslint-disable-line react-hooks/exhaustive-deps

  // 价格随模拟时间推进而波动
  useEffect(() => {
    const timeDiff = simTime.getTime() - lastTickRef.current;
    if (Math.abs(timeDiff) < 1000) return;
    lastTickRef.current = simTime.getTime();

    setPrices((prev) => {
      const next = { ...prev };
      FOREX_PAIRS.forEach((pair) => {
        next[pair.symbol] = priceAt(pair, simTime, timeline);
      });
      return next;
    });
  }, [simTime, timeline, priceAt]);

  return {
    realAnchor,
    realAnchorRef,
    frozenAnchor,
    setFrozenAnchor,
    frozenAnchorRef,
    simStartedRef,
    anchorEnabledRef,
    priceAt,
    prices,
    setPrices,
    lastTickRef,
  };
}

export type ForexMarketState = ReturnType<typeof useForexMarket>;
