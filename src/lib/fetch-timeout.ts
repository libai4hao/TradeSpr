/** 外部行情 / 天气请求统一超时（毫秒） */
export const REQUEST_TIMEOUT_MS = 8000;

function createTimeoutSignal(timeoutMs: number): AbortSignal {
  if (typeof AbortSignal.timeout === 'function') return AbortSignal.timeout(timeoutMs);
  const controller = new AbortController();
  setTimeout(() => {
    controller.abort(new DOMException('请求超时', 'TimeoutError'));
  }, timeoutMs);
  return controller.signal;
}

/**
 * 在调用方 signal 之上叠加统一超时：
 * - 调用方主动取消 → 仍以 AbortError 结束（上层据此跳过降级）；
 * - 超时 → 以 TimeoutError 结束（上层按请求失败处理，可回退 @latest 或降级 mock）。
 */
export function withTimeout(
  signal?: AbortSignal,
  timeoutMs: number = REQUEST_TIMEOUT_MS,
): AbortSignal {
  const timeout = createTimeoutSignal(timeoutMs);
  if (!signal) return timeout;
  if (typeof AbortSignal.any === 'function') return AbortSignal.any([signal, timeout]);

  const controller = new AbortController();
  if (signal.aborted) {
    controller.abort(signal.reason);
    return controller.signal;
  }
  signal.addEventListener('abort', () => controller.abort(signal.reason), { once: true });
  timeout.addEventListener('abort', () => controller.abort(timeout.reason), { once: true });
  return controller.signal;
}