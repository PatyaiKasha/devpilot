import { useCallback, useEffect, useEffectEvent, useState } from 'react';

/**
 * Loads server data for a page (MVP plan §5.4: the server is the source of
 * truth; no global store).
 *
 * `key` names what to load: when it changes, the previous request is
 * aborted and `load(signal)` runs again. Pass `key = null` to wait (for
 * example until the router is ready). Results of an outdated key are never
 * shown, and an aborted request is not an error.
 *
 * Returns `{ status, data, error, reload, setData }`:
 * - `status`: `loading`, `success` or `error`;
 * - `reload()` loads the same key again (the "Try again" button);
 * - `setData(value)` replaces the loaded data, e.g. with the project a
 *   mutation returned, without another request. `setData((current) => next)`
 *   updates it from the latest data, for changes that may overlap.
 */
export function useApiResource(key, load) {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState({ requestKey: null, data: undefined, error: null });
  const requestKey = key === null ? null : `${attempt}:${key}`;

  const run = useEffectEvent((signal) => load(signal));

  useEffect(() => {
    if (requestKey === null) return undefined;
    const controller = new AbortController();
    run(controller.signal).then(
      (data) => {
        if (!controller.signal.aborted) setResult({ requestKey, data, error: null });
      },
      (error) => {
        if (!controller.signal.aborted) setResult({ requestKey, data: undefined, error });
      },
    );
    return () => controller.abort();
  }, [requestKey]);

  const reload = useCallback(() => setAttempt((value) => value + 1), []);
  const setData = useCallback(
    (data) =>
      setResult((current) => ({
        ...current,
        data: typeof data === 'function' ? data(current.data) : data,
        error: null,
      })),
    [],
  );

  if (requestKey === null || result.requestKey !== requestKey) {
    return { status: 'loading', data: undefined, error: null, reload, setData };
  }
  return {
    status: result.error ? 'error' : 'success',
    data: result.data,
    error: result.error,
    reload,
    setData,
  };
}
