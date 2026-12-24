import { useCallback, useEffect, useState } from 'react';

import { getWorker } from './runs-api.js';

export const WORKER_POLL_MS = 3000;

/**
 * Whether the worker is running (contract §8.10): `{ worker, reload }`, where
 * `worker` is `loading`, `running`, `stopped`, or `unknown` when the state
 * could not be read. Only `stopped` may be shown as a fact.
 *
 * It is read again when the window gets the focus back, for example after the
 * worker was started in a terminal, and with `poll` also every 3 s: for a page
 * that waits for the worker. One request at a time.
 */
export function useWorkerState({ poll = false } = {}) {
  const [attempt, setAttempt] = useState(0);
  const [worker, setWorker] = useState('loading');
  const reload = useCallback(() => setAttempt((value) => value + 1), []);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    let timer;

    async function read() {
      let next = 'unknown';
      try {
        next = (await getWorker({ signal })).running ? 'running' : 'stopped';
      } catch {
        // Not a reason for an error on the page: the state is extra information.
      }
      if (signal.aborted) return;
      setWorker(next);
      if (poll) timer = setTimeout(read, WORKER_POLL_MS);
    }

    read();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [poll, attempt]);

  useEffect(() => {
    window.addEventListener('focus', reload);
    return () => window.removeEventListener('focus', reload);
  }, [reload]);

  return { worker, reload };
}
