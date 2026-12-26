import { isFinalExecutionStatus } from '@devpilot/contracts';
import { useCallback, useEffect, useState } from 'react';

import { isApiError } from '../../api/index.js';

import { getRun, listRunEvents } from './runs-api.js';

export const POLL_MS = 1500;
const MAX_RETRY_MS = 15_000;

/** Waits, or rejects as soon as `signal` aborts. */
function pause(ms, signal) {
  return new Promise((resolve, reject) => {
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal.reason);
    };
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

/** The more recent of two states of one run: a slow answer never undoes a newer one. */
const newer = (current, next) =>
  current && Date.parse(current.updatedAt) > Date.parse(next.updatedAt) ? current : next;

const INITIAL = { status: 'loading', run: null, events: [], error: null, pollError: null };

/** How long to wait after this many failed requests in a row. */
const retryDelay = (failures) => Math.min(POLL_MS * 2 ** failures, MAX_RETRY_MS);

/**
 * One run and its events, polled until the run is final (contract §8.10), and
 * again while the worker has a commit to make or a message to suggest for one.
 * Use it in a component with `key={runId}`: the state belongs to one run.
 *
 * One request at a time: the next poll starts after the previous answer, so
 * a slow API gets no pile of them. The run itself is read again only when its
 * status changed. A failed poll is repeated, less often each time.
 *
 * Returns `{ status, run, events, error, pollError, reload, applyRun }`:
 * - `status`: `loading`, `error` (nothing could be loaded) or `success`;
 * - `pollError`: the last poll failed; what is shown may be out of date;
 * - `applyRun(run)`: puts in the run that a cancel or a commit request returned.
 */
export function useRun(runId) {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState(INITIAL);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;

    async function follow() {
      let known = null;
      let after = 0;
      let failures = 0;
      for (;;) {
        let wait = POLL_MS;
        try {
          if (known === null) {
            const run = await getRun(runId, { signal });
            known = run.status;
            setState((current) => ({ ...current, status: 'success', run: newer(current.run, run), error: null }));
          }
          const page = await listRunEvents(runId, { after, signal });
          after = page.nextAfter;
          if (page.events.length > 0) {
            setState((current) => ({ ...current, events: [...current.events, ...page.events] }));
          }
          if (page.status !== known) {
            const run = await getRun(runId, { signal });
            known = run.status;
            setState((current) => ({ ...current, run: newer(current.run, run) }));
          }
          failures = 0;
          setState((current) => (current.pollError ? { ...current, pollError: null } : current));
          if (page.hasMore) continue;
          // `page.status`, not `known`: the run may have finished after this page was read.
          if (isFinalExecutionStatus(page.status)) return;
        } catch (error) {
          if (signal.aborted) return;
          if (known === null || isApiError(error, 'RESOURCE_NOT_FOUND')) {
            setState({ ...INITIAL, status: 'error', error });
            return;
          }
          failures += 1;
          wait = retryDelay(failures);
          setState((current) => ({ ...current, pollError: error }));
        }
        await pause(wait, signal);
      }
    }

    // The only rejection left is the pause of a page that was left.
    follow().catch(() => {});
    return () => controller.abort();
  }, [runId, attempt]);

  const commit = state.run?.commit;
  const isWaiting = commit?.state === 'requested' || commit?.suggestion.state === 'writing';
  useEffect(() => {
    if (!isWaiting) return undefined;
    const controller = new AbortController();
    const { signal } = controller;

    // Until the state changes: this effect is then cleaned up.
    async function followCommit() {
      let failures = 0;
      for (;;) {
        await pause(retryDelay(failures), signal);
        try {
          const run = await getRun(runId, { signal });
          failures = 0;
          setState((current) => ({ ...current, run: newer(current.run, run), pollError: null }));
        } catch (error) {
          if (signal.aborted) return;
          failures += 1;
          setState((current) => ({ ...current, pollError: error }));
        }
      }
    }

    followCommit().catch(() => {});
    return () => controller.abort();
  }, [runId, isWaiting]);

  const reload = useCallback(() => {
    setState(INITIAL);
    setAttempt((value) => value + 1);
  }, []);
  const applyRun = useCallback((run) => setState((current) => ({ ...current, run: newer(current.run, run) })), []);

  return { ...state, reload, applyRun };
}
