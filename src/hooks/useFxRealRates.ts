import { useEffect, useRef, useState } from 'react';
import { getRatesData } from '@/services/market';

export interface FxRealRateAnchor {
  /** 1 单位货币兑 CNY 的真实汇率表（currency-api 快照） */
  rates: Record<string, number>;
  /** 数据日期 YYYY-MM-DD */
  date: string;
}

const MAX_RETRIES = 3;
const RETRY_DELAY_MS = 5000;

/**
 * FX 模拟「当前时间线」的真实汇率锚点：拉取真实快照（真实源失败降级 mock 时返回 null，不拿 mock 冒充真实）。
 * 历史时间线不需要锚定，调用方传 enabled=false 即可避免无谓请求。
 * 失败后最多重试 3 次（5s 间隔），避免一次网络抖动让整轮都回退模拟基准。
 */
export function useFxRealRates(enabled: boolean): FxRealRateAnchor | null {
  const [anchor, setAnchor] = useState<FxRealRateAnchor | null>(null);
  const [attempt, setAttempt] = useState(0);
  const retryTimerRef = useRef<number | null>(null);

  useEffect(() => {
    /* eslint-disable react-hooks/set-state-in-effect -- 关闭锚定时同步清空，避免历史时间线沿用旧锚点 */
    if (!enabled) {
      setAnchor(null);
      setAttempt(0);
      if (retryTimerRef.current) {
        window.clearTimeout(retryTimerRef.current);
        retryTimerRef.current = null;
      }
      return;
    }
    /* eslint-enable react-hooks/set-state-in-effect */

    const controller = new AbortController();
    const scheduleRetry = () => {
      if (attempt >= MAX_RETRIES || retryTimerRef.current) return;
      retryTimerRef.current = window.setTimeout(() => {
        retryTimerRef.current = null;
        setAttempt((n) => n + 1);
      }, RETRY_DELAY_MS);
    };

    void getRatesData(controller.signal)
      .then((data) => {
        if (controller.signal.aborted) return;
        if (data.source !== 'real') {
          scheduleRetry();
          return;
        }
        setAnchor({ rates: data.rates, date: data.date });
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        console.warn('[ForexTradingSection] 真实汇率锚点获取失败，当前时间线回退模拟基准', error);
        scheduleRetry();
      });

    return () => {
      controller.abort();
      if (retryTimerRef.current) {
        window.clearTimeout(retryTimerRef.current);
        retryTimerRef.current = null;
      }
    };
  }, [enabled, attempt]);

  return anchor;
}
