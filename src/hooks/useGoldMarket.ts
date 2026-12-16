import { useState, useMemo, useEffect, useRef } from 'react';
import {
  getGoldData,
  fetchRealGoldHistory,
  type MarketGoldSnapshot,
} from '@/services/market';
import { generateMockGoldPrices } from '@/data/gold';

export type GoldHistoryStatus = 'idle' | 'loading' | 'ready' | 'error';

/**
 * 黄金模块数据 Hook：真实快照 + 30 天现货历史；降级 mock 时保留 mock 自带涨跌。
 * 真实源历史未就绪时通过 historyStatus 明确告知 UI，禁止把 0.00% 当成真实涨跌展示。
 */
export function useGoldMarket(refreshKey: number) {
  const [loading, setLoading] = useState(true);
  const [snapshot, setSnapshot] = useState<MarketGoldSnapshot | null>(null);
  const [spotHistory, setSpotHistory] = useState<Array<{ date: string; price: number }>>([]);
  const [missingDates, setMissingDates] = useState<string[]>([]);
  const [historyStatus, setHistoryStatus] = useState<GoldHistoryStatus>('idle');
  const snapshotRequestIdRef = useRef(0);
  const historyRequestIdRef = useRef(0);
  /** 已加载历史对应的数据日期：同一日期的手动刷新沿用历史，避免无谓清空闪烁 */
  const historyDateRef = useRef<string | null>(null);

  // 快照加载：真实优先（XAU 现价 + 国内派生），失败降级 mock。
  /* eslint-disable react-hooks/set-state-in-effect -- 进入加载态需在 effect 内同步置位（同 WeatherSection 模式）。 */
  useEffect(() => {
    const requestId = ++snapshotRequestIdRef.current;
    const controller = new AbortController();
    setLoading(true);

    void getGoldData(controller.signal, refreshKey)
      .then((data) => {
        if (requestId !== snapshotRequestIdRef.current || controller.signal.aborted) return;
        if (data.source !== 'real') {
          historyRequestIdRef.current += 1;
          historyDateRef.current = null;
          setSpotHistory([]);
          setMissingDates([]);
          setHistoryStatus('idle');
        }
        setSnapshot(data);
        setLoading(false);
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        console.error('[GoldSection] 金价快照加载失败', error);
        if (requestId === snapshotRequestIdRef.current) setLoading(false);
      });

    return () => controller.abort();
  }, [refreshKey]);

  // 真实现货历史走势（30 天，CDN 逐日并行拉取）；快照为真实源时同步进入 loading 态
  useEffect(() => {
    if (!snapshot || snapshot.source !== 'real') {
      historyDateRef.current = null;
      return;
    }
    // 30 天现货历史按数据日期归档：同一天刷新只更新现价，不重拉/不清空历史
    if (historyDateRef.current === snapshot.date) return;
    historyDateRef.current = snapshot.date;
    const requestId = ++historyRequestIdRef.current;
    const controller = new AbortController();
    setHistoryStatus('loading');
    setSpotHistory([]);
    setMissingDates([]);

    void fetchRealGoldHistory(30, controller.signal, snapshot.date)
      .then(({ points, missingDates: missing }) => {
        if (requestId !== historyRequestIdRef.current || controller.signal.aborted) return;
        if (points.length < 2) {
          historyDateRef.current = null;
          setSpotHistory([]);
          setMissingDates([]);
          setHistoryStatus('error');
          return;
        }
        setSpotHistory(points);
        setMissingDates(missing);
        setHistoryStatus('ready');
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        console.warn('[GoldSection] 金价历史拉取失败', error);
        if (requestId === historyRequestIdRef.current) {
          historyDateRef.current = null;
          setSpotHistory([]);
          setMissingDates([]);
          setHistoryStatus('error');
        }
      });

    return () => controller.abort();
  }, [snapshot]);
  /* eslint-enable react-hooks/set-state-in-effect */

  const goldPrices = useMemo(() => {
    if (snapshot && snapshot.source === 'real') {
      // 真实快照：涨跌以 30 天现货历史首尾为基准（国内品类同比例换算涨跌百分比）。
      // 历史未就绪时返回 0 占位，调用方必须按 historyStatus 渲染「加载中 / 暂缺」而非展示 0.00%。
      const first = historyStatus === 'ready' ? spotHistory[0]?.price : undefined;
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
  }, [snapshot, spotHistory, refreshKey, historyStatus]);

  return { loading, snapshot, spotHistory, missingDates, historyStatus, goldPrices };
}