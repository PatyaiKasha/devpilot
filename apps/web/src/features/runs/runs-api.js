// The eight Agent Executions endpoints (contract §8.10), checked against the
// shared schemas from @devpilot/contracts. The screens call an execution a
// "run". Every call rejects with an ApiClientError (src/api/api-errors.js),
// or with the AbortError of an aborted `signal`.
import {
  EXECUTION_LIMITS,
  executionDiffSchema,
  executionEventsPageSchema,
  executionSchema,
  executionSummarySchema,
  executionWorkerSchema,
} from '@devpilot/contracts';

import { apiPath, getApiClient } from '../../api/index.js';

/** `GET /executions`: `{ data: ExecutionSummary[], meta }`. `query` as in contract §8.10. */
export function listRuns(query, { signal } = {}) {
  return getApiClient().list('/executions', { itemSchema: executionSummarySchema, query, signal });
}

/** `{ running }`: whether the worker, which starts the runs, is connected. */
export function getWorker({ signal } = {}) {
  return getApiClient().get('/executions/worker', { schema: executionWorkerSchema, signal });
}

/** Puts a run in the queue; the worker starts it. */
export function createRun(input) {
  return getApiClient().post('/executions', { schema: executionSchema, body: input });
}

export function getRun(runId, { signal } = {}) {
  return getApiClient().get(apiPath`/executions/${runId}`, { schema: executionSchema, signal });
}

/** One poll: `{ status, events, nextAfter, hasMore }`, the events with a sequence above `after`. */
export function listRunEvents(runId, { after, signal }) {
  return getApiClient().get(apiPath`/executions/${runId}/events`, {
    schema: executionEventsPageSchema,
    query: { after, limit: EXECUTION_LIMITS.EVENTS_PAGE_MAX },
    signal,
  });
}

/** `{ diff, truncated }`; empty while the run is not finished. */
export function getRunDiff(runId, { signal } = {}) {
  return getApiClient().get(apiPath`/executions/${runId}/diff`, { schema: executionDiffSchema, signal });
}

/** Cancels a queued run at once; asks the worker to stop a started one. */
export function cancelRun(runId) {
  return getApiClient().post(apiPath`/executions/${runId}/cancel`, { schema: executionSchema });
}

/** Asks the worker to commit the changes of a finished run; `run.commit` tells how it goes. */
export function commitRun(runId, { message }) {
  return getApiClient().post(apiPath`/executions/${runId}/commit`, { schema: executionSchema, body: { message } });
}
