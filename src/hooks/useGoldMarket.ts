import { useState, useMemo, useEffect, useRef } from 'react';
import {
  getGoldData,
  fetchRealGoldHistory,
  type MarketGoldSnapshot,
} from '@/services/market';
import { generateMockGoldPrices } from '@/data/gold';

/**
 * 黄金模块数据 Hook：真实快照 + 30 天现货历史；降级 mock 时保留 mock 自带涨跌。
 */
export function useGoldMarket(refreshKey: number) {
  const [loading, setLoading] = useState(true);
  const [snapshot, setSnapshot] = useState<MarketGoldSnapshot | null>(null);
  const [spotHistory, setSpotHistory] = useState<Array<{ date: string; price: number }>>([]);
  const [missingDates, setMissingDates] = useState<string[]>([]);
  const requestIdRef = useRef(0);

  // 快照加载：真实优先（XAU 现价 + 国内派生），失败降级 mock。
  /* eslint-disable react-hooks/set-state-in-effect -- 进入加载态需在 effect 内同步置位（同 WeatherSection 模式）。 */
  useEffect(() => {
    const requestId = ++requestIdRef.current;
    const controller = new AbortController();
    setLoading(true);

    void getGoldData(controller.signal, refreshKey)
      .then((data) => {
        if (requestId !== requestIdRef.current || controller.signal.aborted) return;
        if (data.source !== 'real') {
          setSpotHistory([]);
          setMissingDates([]);
        }
        setSnapshot(data);
        setLoading(false);
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        console.error('[GoldSection] 金价快照加载失败', error);
        if (requestId === requestIdRef.current) setLoading(false);
      });

    return () => controller.abort();
  }, [refreshKey]);
  /* eslint-enable react-hooks/set-state-in-effect */

  // 真实现货历史走势（30 天，CDN 逐日并行拉取）
  useEffect(() => {
    if (!snapshot || snapshot.source !== 'real') return;
    const requestId = ++requestIdRef.current;
    const controller = new AbortController();

    void fetchRealGoldHistory(30, controller.signal, snapshot.date)
      .then(({ points, missingDates: missing }) => {
        if (requestId !== requestIdRef.current || controller.signal.aborted) return;
        setSpotHistory(points);
        setMissingDates(missing);
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        console.warn('[GoldSection] 金价历史拉取失败', error);
        setSpotHistory([]);
        setMissingDates([]);
      });

    return () => controller.abort();
  }, [snapshot]);

  const goldPrices = useMemo(() => {
    if (snapshot && snapshot.source === 'real') {
      // 真实快照：涨跌以 30 天现货历史首尾为基准（国内品类同比例换算涨跌百分比）
      const first = spotHistory[0]?.price;
      const last = spotHistory.at(-1)?.price ?? snapshot.prices[0].price;
      const changePercent =
        first !== undefined && first > 0 ? +(((last - first) / first) * 100).toFixed(2) : 0;
      // 涨跌幅以首日为基准、现价按同比例换算：change = 现价 - 现价 / (1 + pct) = 现价 × (last - first) / last
      const changeRatio =
        first !== undefined && first > 0 && last > 0 ? (last - first) / last : 0;
      return snapshot.prices.map((p) => ({
        ...p,
        change: +(p.price * changeRatio).toFixed(2),
        changePercent,
      }));
    }
    // 无快照或降级 mock：保留 mock 生成器自带的涨跌数据
    return snapshot ? snapshot.prices : generateMockGoldPrices(refreshKey);
  }, [snapshot, spotHistory, refreshKey]);

  return { loading, snapshot, spotHistory, missingDates, goldPrices };
}