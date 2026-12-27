// An in-memory stand-in for the Agent Executions endpoints (contract §8.10),
// with the Agent Profiles, Tasks and Projects fakes behind the same fake
// `fetch`. Responses use the real envelopes, so page tests run through the
// real API client and the shared response schemas. Nothing runs by itself:
// a test plays the worker with `advance`.
import { commitExecutionInputSchema, createExecutionInputSchema, isFinalExecutionStatus, listExecutionsQuerySchema } from '@devpilot/contracts';
import { vi } from 'vitest';

import { createFakeAgentProfilesApi } from '../agent-profiles/fake-agent-profiles-api.js';
import { createFakeTasksApi } from '../tasks/fake-tasks-api.js';

const PREFIX = '/api/v1';
const LONG_FIELDS = new Set(['agents', 'prompt', 'timeoutSeconds', 'result', 'changedFiles', 'commit']);

/** The `commit` of a run in this state. */
export function makeCommit(state = 'unavailable', overrides = {}) {
  return { state, message: null, hash: null, failure: null, requestedAt: null, finishedAt: null, suggestion: { state: 'none', message: null }, ...overrides };
}

function json(status, body) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

function errorBody(code, details) {
  return { error: { code, message: `${code} (server text)`, requestId: 'req_fake', ...(details ? { details } : {}) } };
}

let clock = Date.parse('2026-12-23T10:00:00.000Z');
const nextTimestamp = () => new Date((clock += 1000)).toISOString();
let lastId = 0;

/** An Execution DTO: `queued` unless `overrides` say otherwise; the times follow the status. */
export function makeRun(overrides = {}) {
  lastId += 1;
  const createdAt = nextTimestamp();
  const status = overrides.status ?? 'queued';
  const started = status !== 'queued';
  return {
    id: `00000000-0000-4000-b000-${String(lastId).padStart(12, '0')}`,
    agentProfileId: 'agent-1',
    agentProfileName: 'Writer',
    projectId: 'project-1',
    projectName: 'App',
    taskId: null,
    adapter: 'claude_code',
    model: started ? 'claude-fake' : null,
    status,
    agents: [],
    prompt: 'Fix the typos.',
    timeoutSeconds: 900,
    result: null,
    changedFiles: [],
    commit: makeCommit(),
    failure: status === 'failed' ? { code: 'agent_failed', message: 'It failed.', retryAt: null } : null,
    cancelRequestedAt: status === 'cancelled' ? createdAt : null,
    startedAt: started ? createdAt : null,
    finishedAt: isFinalExecutionStatus(status) ? nextTimestamp() : null,
    createdAt,
    updatedAt: createdAt,
    ...overrides,
  };
}

/**
 * `createFakeRunsApi({ runs, events, diffs, pageSize, profiles, projects, tasks, worker })`:
 * `events` and `diffs` are `{ [runId]: … }`; `pageSize` limits one answer with events;
 * `worker` is the answer about the worker, and a test may change its `running`.
 *
 * Returns `{ fetch, runs, worker, requests, advance, addEvents, failNext, hold, release }`:
 * - `advance(run, changes)`: the worker's part, with the status event;
 * - `failNext(method, pathPattern, { status, code, details })`: the next match fails;
 * - `hold(pathPattern)`: matching requests wait until `release()`.
 */
export function createFakeRunsApi({ runs: initial = [], events = {}, diffs = {}, pageSize = 200, profiles = [], projects = [], tasks = [], worker = { running: true } } = {}) {
  const profilesApi = createFakeAgentProfilesApi({ profiles, projects });
  const tasksApi = createFakeTasksApi({ projects, tasks });
  const runs = initial.map((run) => ({ ...run }));
  const log = new Map(runs.map((run) => [run.id, []]));
  const requests = [];
  const failures = [];
  let held = null;

  function addEvents(run, list) {
    const known = log.get(run.id);
    for (const event of list) {
      const step = ['message', 'tool_used', 'action_denied'].includes(event.type) ? { agentCall: null } : {};
      known.push({ sequence: known.length + 1, createdAt: nextTimestamp(), ...step, ...event });
    }
  }
  for (const run of runs) addEvents(run, events[run.id] ?? []);

  function advance({ id }, changes) {
    const run = runs.find((item) => item.id === id);
    const now = nextTimestamp();
    Object.assign(run, { updatedAt: now }, changes);
    if (changes.status) {
      if (changes.status !== 'queued') run.startedAt ??= now;
      if (isFinalExecutionStatus(changes.status)) run.finishedAt ??= now;
      addEvents(run, [{ type: 'status_changed', status: changes.status }]);
    }
  }

  function list(query) {
    const parsed = listExecutionsQuerySchema.safeParse(query);
    if (!parsed.success) return json(400, errorBody('VALIDATION_ERROR'));
    const { page, pageSize: size, sortBy, sortOrder, ...filters } = parsed.data;
    const matching = runs
      .filter((run) => Object.entries(filters).every(([field, value]) => value === undefined || run[field] === value))
      .toSorted((a, b) => (sortOrder === 'asc' ? 1 : -1) * (a[sortBy] < b[sortBy] ? -1 : 1));
    return json(200, {
      data: matching
        .slice((page - 1) * size, page * size)
        .map((run) => Object.fromEntries(Object.entries(run).filter(([field]) => !LONG_FIELDS.has(field)))),
      meta: { page, pageSize: size, totalItems: matching.length, totalPages: Math.ceil(matching.length / size) },
    });
  }

  function handle(method, path, query, body) {
    if (path === '/executions' && method === 'GET') return list(query);
    if (path === '/executions' && method === 'POST') {
      const run = makeRun(createExecutionInputSchema.parse(body));
      runs.push(run);
      log.set(run.id, []);
      return json(201, { data: run });
    }
    if (path === '/executions/worker' && method === 'GET') return json(200, { data: worker });
    const [, id, action] = path.match(/^\/executions\/([^/]+)(?:\/(events|diff|cancel|commit))?$/) ?? [];
    const run = runs.find((item) => item.id === id);
    if (!run) return json(404, errorBody('RESOURCE_NOT_FOUND'));
    if (action === 'events') {
      const waiting = log.get(id).filter((event) => event.sequence > Number(query.after));
      const page = waiting.slice(0, pageSize);
      return json(200, {
        data: {
          status: run.status,
          events: page,
          nextAfter: page.at(-1)?.sequence ?? Number(query.after),
          hasMore: waiting.length > page.length,
        },
      });
    }
    if (action === 'diff') return json(200, { data: diffs[id] ?? { diff: '', truncated: false } });
    if (action === 'cancel') {
      if (isFinalExecutionStatus(run.status)) return json(409, errorBody('EXECUTION_FINISHED'));
      const queued = run.status === 'queued';
      advance(run, { cancelRequestedAt: nextTimestamp(), ...(queued ? { status: 'cancelled', finishedAt: nextTimestamp() } : {}) });
      if (queued) run.startedAt = null;
      return json(200, { data: run });
    }
    if (action === 'commit') {
      const { message } = commitExecutionInputSchema.parse(body);
      if (['requested', 'committed'].includes(run.commit.state)) return json(409, errorBody('EXECUTION_ALREADY_COMMITTED'));
      if (run.commit.state === 'unavailable') return json(409, errorBody('EXECUTION_NOT_COMMITTABLE'));
      advance(run, { commit: makeCommit('requested', { message, requestedAt: nextTimestamp(), suggestion: run.commit.suggestion }) });
      return json(200, { data: run });
    }
    return json(200, { data: run });
  }

  const fetch = vi.fn(async (url, init = {}) => {
    const { pathname, searchParams } = new URL(url);
    const method = init.method ?? 'GET';
    const path = pathname.slice(PREFIX.length);
    const query = Object.fromEntries(searchParams);
    const body = init.body === undefined ? undefined : JSON.parse(init.body);
    requests.push({ method, path, query, body });

    if (held?.pathPattern.test(path)) await held.promise;
    if (init.signal?.aborted) throw new DOMException('aborted', 'AbortError');

    const index = failures.findIndex((failure) => failure.method === method && failure.pathPattern.test(path));
    if (index !== -1) {
      const [{ status, code, details }] = failures.splice(index, 1);
      return json(status, errorBody(code, details));
    }
    if (path.startsWith('/executions')) return handle(method, path, query, body);
    if (path.startsWith('/tasks')) return tasksApi.fetch(url, init);
    return profilesApi.fetch(url, init);
  });

  return {
    fetch,
    runs,
    worker,
    requests,
    advance,
    addEvents,
    failNext: (method, pathPattern, error) => failures.push({ method, pathPattern, ...error }),
    hold(pathPattern) {
      const { promise, resolve } = Promise.withResolvers();
      held = { pathPattern, promise, resolve };
    },
    release() {
      held?.resolve();
      held = null;
    },
  };
}
