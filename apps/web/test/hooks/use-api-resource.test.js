// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { useApiResource } from '../../src/hooks/use-api-resource.js';

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe('useApiResource', () => {
  it('is loading until the data arrives', async () => {
    const request = deferred();
    const { result } = renderHook(() => useApiResource('a', () => request.promise));
    expect(result.current.status).toBe('loading');

    await act(async () => request.resolve({ id: 1 }));
    expect(result.current).toMatchObject({ status: 'success', data: { id: 1 }, error: null });
  });

  it('waits while the key is null', () => {
    const load = vi.fn(async () => 'x');
    const { result } = renderHook(() => useApiResource(null, load));
    expect(result.current.status).toBe('loading');
    expect(load).not.toHaveBeenCalled();
  });

  it('reports a failure, and loads again on reload', async () => {
    const load = vi.fn().mockRejectedValueOnce(new Error('down')).mockResolvedValueOnce('back');
    const { result } = renderHook(() => useApiResource('a', load));

    await waitFor(() => expect(result.current.status).toBe('error'));
    expect(result.current.error.message).toBe('down');

    act(() => result.current.reload());
    expect(result.current.status).toBe('loading');
    await waitFor(() => expect(result.current.data).toBe('back'));
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('aborts the request of a previous key and never shows its result', async () => {
    const requests = { a: deferred(), b: deferred() };
    const signals = {};
    const { result, rerender } = renderHook(({ key }) =>
      useApiResource(key, (signal) => {
        signals[key] = signal;
        return requests[key].promise;
      }),
    { initialProps: { key: 'a' } });

    rerender({ key: 'b' });
    expect(signals.a.aborted).toBe(true);
    expect(signals.b.aborted).toBe(false);

    await act(async () => requests.a.resolve('stale'));
    expect(result.current.status).toBe('loading');
    await act(async () => requests.b.resolve('fresh'));
    expect(result.current.data).toBe('fresh');
  });

  it('setData replaces the loaded data without a request', async () => {
    const load = vi.fn(async () => 'first');
    const { result } = renderHook(() => useApiResource('a', load));
    await waitFor(() => expect(result.current.data).toBe('first'));

    act(() => result.current.setData('second'));
    expect(result.current).toMatchObject({ status: 'success', data: 'second' });
    expect(load).toHaveBeenCalledOnce();
  });

  it('setData with a function updates from the latest data', async () => {
    const { result } = renderHook(() => useApiResource('a', async () => [1]));
    await waitFor(() => expect(result.current.data).toEqual([1]));

    act(() => {
      result.current.setData((current) => [...current, 2]);
      result.current.setData((current) => [...current, 3]);
    });
    expect(result.current.data).toEqual([1, 2, 3]);
  });
});
