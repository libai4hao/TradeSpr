import { useEffect, useState } from 'react';
import { getRatesData } from '@/services/market';

export interface FxRealRateAnchor {
  /** 1 单位货币兑 CNY 的真实汇率表（currency-api 快照） */
  rates: Record<string, number>;
  /** 数据日期 YYYY-MM-DD */
  date: string;
}

/**
 * FX 模拟「当前时间线」的真实汇率锚点：拉取真实快照（真实源失败降级 mock 时返回 null，不拿 mock 冒充真实）。
 * 历史时间线不需要锚定，调用方传 enabled=false 即可避免无谓请求。
 */
export function useFxRealRates(enabled: boolean): FxRealRateAnchor | null {
  const [anchor, setAnchor] = useState<FxRealRateAnchor | null>(null);

  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    void getRatesData(controller.signal)
      .then((data) => {
        if (controller.signal.aborted || data.source !== 'real') return;
        setAnchor({ rates: data.rates, date: data.date });
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        console.warn('[ForexTradingSection] 真实汇率锚点获取失败，当前时间线回退模拟基准', error);
      });
    return () => controller.abort();
  }, [enabled]);

  return anchor;
}