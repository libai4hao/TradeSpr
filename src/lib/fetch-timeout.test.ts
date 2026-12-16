import { describe, expect, it } from 'vitest';
import { REQUEST_TIMEOUT_MS, withTimeout } from './fetch-timeout';

describe('withTimeout', () => {
  it('未传调用方 signal 时返回带超时的信号，到期以 TimeoutError 中止', async () => {
    const signal = withTimeout(undefined, 20);

    expect(signal.aborted).toBe(false);
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(signal.aborted).toBe(true);
    expect((signal.reason as DOMException).name).toBe('TimeoutError');
  });

  it('调用方取消时沿 AbortError 中止，且不提前触发超时', () => {
    const controller = new AbortController();
    const signal = withTimeout(controller.signal, REQUEST_TIMEOUT_MS);

    controller.abort();
    expect(signal.aborted).toBe(true);
    expect((signal.reason as DOMException).name).toBe('AbortError');
  });

  it('调用方已取消时返回的信号立即处于中止态', () => {
    const controller = new AbortController();
    controller.abort();
    const signal = withTimeout(controller.signal, 50);

    expect(signal.aborted).toBe(true);
  });
});