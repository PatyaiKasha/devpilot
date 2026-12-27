// Agent Executions (contract §7.8, ADR-005).
import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import {
  COMMIT_SUGGESTION_STATES,
  EXECUTION_COMMIT_FAILURE_CODES,
  EXECUTION_COMMIT_STATES,
  EXECUTION_EVENT_TYPES,
  EXECUTION_FAILURE_CODES,
  EXECUTION_STATUSES,
  EXECUTION_LIMITS,
  FINAL_EXECUTION_STATUSES,
  commitExecutionInputSchema,
  createExecutionInputSchema,
  executionCommitSchema,
  executionDiffResponseSchema,
  executionEventSchema,
  executionEventsPageSchema,
  executionEventsResponseSchema,
  executionFailureSchema,
  executionIdParamsSchema,
  executionListResponseSchema,
  executionResponseSchema,
  executionSchema,
  executionSummarySchema,
  executionWorkerResponseSchema,
  isFinalExecutionStatus,
  listExecutionEventsQuerySchema,
  listExecutionsQuerySchema,
  nullableLocalPathInputSchema,
  projectRelativePathSchema,
} from '../src/index.js';

const ok = (schema, value) => schema.safeParse(value).success;
const without = (object, key) => Object.fromEntries(Object.entries(object).filter(([name]) => name !== key));
const at = (minute) => `2026-12-23T10:${String(minute).padStart(2, '0')}:00.000Z`;

/** The contract §7.8 example. */
const execution = {
  id: 'exe_01J',
  agentProfileId: 'agent_01J',
  agentProfileName: 'Code Reviewer',
  projectId: 'prj_01J',
  projectName: 'DevPilot',
  taskId: null,
  agents: [{ agentProfileId: 'agent_02J', agentProfileName: 'Developer', canEdit: true }],
  adapter: 'claude_code',
  model: 'claude-example',
  status: 'completed',
  prompt: 'Fix the typos in the README.',
  timeoutSeconds: 900,
  result: 'Fixed three typos.',
  changedFiles: [{ path: 'README.md', change: 'modified', ignored: false }],
  commit: { state: 'available', message: null, hash: null, failure: null, requestedAt: null, finishedAt: null, suggestion: { state: 'none', message: null } },
  failure: null,
  cancelRequestedAt: null,
  startedAt: at(1),
  finishedAt: at(2),
  createdAt: at(0),
  updatedAt: at(2),
};
const DETAIL_ONLY = ['agents', 'prompt', 'timeoutSeconds', 'result', 'changedFiles', 'commit'];
const summary = Object.fromEntries(Object.entries(execution).filter(([key]) => !DETAIL_ONLY.includes(key)));
const failure = { code: 'timed_out', message: 'The time limit was reached.', retryAt: null };

const unavailable = { commit: { ...execution.commit, state: 'unavailable' } };
const byStatus = {
  queued: { status: 'queued', startedAt: null, finishedAt: null, ...unavailable },
  starting: { status: 'starting', finishedAt: null, ...unavailable },
  running: { status: 'running', finishedAt: null, ...unavailable },
  completed: {},
  failed: { status: 'failed', failure },
  cancelled: { status: 'cancelled', cancelRequestedAt: at(1) },
};

describe('execution enums (contract §7.8)', () => {
  it('have the documented values and order', () => {
    expect(EXECUTION_STATUSES).toEqual(['queued', 'starting', 'running', 'completed', 'failed', 'cancelled']);
    expect(FINAL_EXECUTION_STATUSES).toEqual(['completed', 'failed', 'cancelled']);
    expect(EXECUTION_FAILURE_CODES).toEqual([
      'queue_expired',
      'cli_unavailable', 'not_signed_in', 'vendor_key_in_use', 'plan_limit_reached', 'project_path_unavailable',
      'working_tree_not_clean', 'timed_out', 'worker_stopped', 'agent_limit_reached', 'agent_failed',
    ]);
  });

  it('isFinalExecutionStatus splits the lifecycle', () => {
    expect(EXECUTION_STATUSES.filter(isFinalExecutionStatus)).toEqual(FINAL_EXECUTION_STATUSES);
  });

  it('EXECUTION_EVENT_TYPES lists every event of the union', () => {
    expect(executionEventSchema.options.map((option) => option.shape.type.value)).toEqual(EXECUTION_EVENT_TYPES);
  });
});

describe('the commit of an execution (contract §7.8, D-018)', () => {
  const hash = 'a'.repeat(40);
  const requested = { ...execution.commit, state: 'requested', message: 'Fix the typos', requestedAt: at(3) };
  const byState = {
    unavailable: { ...execution.commit, state: 'unavailable' },
    available: execution.commit,
    requested,
    committed: { ...requested, state: 'committed', hash, finishedAt: at(4) },
    failed: { ...requested, state: 'failed', failure: { code: 'head_moved', message: 'Moved.' }, finishedAt: at(4) },
  };

  it('has the documented states and failure codes', () => {
    expect(EXECUTION_COMMIT_STATES).toEqual(['unavailable', 'available', 'requested', 'committed', 'failed']);
    expect(EXECUTION_COMMIT_FAILURE_CODES).toEqual([
      'request_expired', 'project_path_unavailable', 'filter_not_allowed', 'head_moved', 'changes_differ', 'author_unknown', 'commit_failed',
    ]);
  });

  it.each(EXECUTION_COMMIT_STATES)('accepts a consistent %s commit, and no field of another state', (state) => {
    const commit = byState[state];
    expect(executionCommitSchema.parse(commit)).toEqual(commit);
    const other = { message: 'x', hash, failure: byState.failed.failure, requestedAt: at(3), finishedAt: at(4) };
    for (const [field, value] of Object.entries(other)) {
      expect(ok(executionCommitSchema, { ...commit, [field]: commit[field] === null ? value : null }), field).toBe(false);
    }
  });

  it('has a suggested message only when it is ready, and none when there is nothing to commit', () => {
    expect(COMMIT_SUGGESTION_STATES).toEqual(['none', 'writing', 'ready']);
    const accepts = (state, suggestion) => ok(executionCommitSchema, { ...byState[state], suggestion });
    const ready = { state: 'ready', message: 'Fix two typos' };
    const writing = { state: 'writing', message: null };
    for (const state of ['available', 'requested', 'committed', 'failed']) {
      expect(accepts(state, ready) && accepts(state, writing)).toBe(true);
    }
    expect(accepts('unavailable', ready) || accepts('unavailable', writing)).toBe(false);
    for (const wrong of [{ ...ready, message: null }, { ...writing, message: 'x' }, { state: 'none', message: 'x' }, { ...ready, message: '' }]) {
      expect(accepts('available', wrong)).toBe(false);
    }
  });

  it('is unavailable until the execution has finished', () => {
    for (const status of ['queued', 'starting', 'running']) {
      expect(ok(executionSchema, { ...execution, ...byStatus[status], commit: byState.available })).toBe(false);
    }
  });

  it('takes a trimmed message of the documented length', () => {
    const max = EXECUTION_LIMITS.COMMIT_MESSAGE_MAX;
    expect(commitExecutionInputSchema.parse({ message: '  Fix\n\nMore \n' })).toEqual({ message: 'Fix\n\nMore' });
    expect(ok(commitExecutionInputSchema, { message: 'x'.repeat(max) })).toBe(true);
    for (const input of [{}, { message: ' \n ' }, { message: 'x'.repeat(max + 1) }, { message: 'a\0b' }, { message: 'a', push: true }]) {
      expect(ok(commitExecutionInputSchema, input)).toBe(false);
    }
  });
});

describe('executionSchema and executionSummarySchema (contract §7.8)', () => {
  it('accept the contract example', () => {
    expect(executionSchema.parse(execution)).toEqual(execution);
    expect(executionSummarySchema.parse(summary)).toEqual(summary);
  });

  it.each(Object.keys(execution))('requires %s', (key) => {
    expect(ok(executionSchema, without(execution, key))).toBe(false);
  });

  it.each(DETAIL_ONLY)('the summary has no %s', (key) => {
    expect(ok(executionSummarySchema, { ...summary, [key]: execution[key] })).toBe(false);
  });

  it.each(EXECUTION_STATUSES)('accepts a consistent %s execution', (status) => {
    expect(ok(executionSchema, { ...execution, ...byStatus[status] })).toBe(true);
    expect(ok(executionSummarySchema, { ...summary, ...without(byStatus[status], 'commit') })).toBe(true);
  });

  it('accepts executions that ended before the worker took them', () => {
    expect(ok(executionSchema, { ...execution, ...byStatus.cancelled, startedAt: null })).toBe(true);
    expect(ok(executionSchema, { ...execution, ...byStatus.failed, startedAt: null })).toBe(true);
  });

  it.each([
    ['a running execution with finishedAt', { ...byStatus.running, finishedAt: at(2) }],
    ['a completed execution without finishedAt', { finishedAt: null }],
    ['a failed execution without a failure', { status: 'failed' }],
    ['a completed execution with a failure', { failure }],
    ['a queued execution with startedAt', { ...byStatus.queued, startedAt: at(1) }],
    ['a running execution without startedAt', { ...byStatus.running, startedAt: null }],
    ['a cancelled execution nobody cancelled', { status: 'cancelled' }],
  ])('reject %s', (_, change) => {
    expect(ok(executionSchema, { ...execution, ...change })).toBe(false);
    expect(ok(executionSummarySchema, { ...summary, ...change })).toBe(false);
  });

  it.each([
    ['ownerId', { ownerId: 'x' }],
    ['the project folder', { localPath: '/srv/projects/devpilot' }],
    ['a cost', { totalCostUsd: 0.1 }],
    ['an unknown adapter', { adapter: 'codex' }],
    ['an unknown status', { status: 'paused' }],
    ['an absolute changed path', { changedFiles: [{ path: '/etc/passwd', change: 'modified' }] }],
    ['a result over 100,000', { result: 'a'.repeat(100_001) }],
  ])('rejects %s', (_, change) => {
    expect(ok(executionSchema, { ...execution, ...change })).toBe(false);
  });

  it('retryAt belongs to plan_limit_reached only', () => {
    expect(ok(executionFailureSchema, { ...failure, code: 'plan_limit_reached', retryAt: at(5) })).toBe(true);
    expect(ok(executionFailureSchema, { ...failure, code: 'plan_limit_reached' })).toBe(true);
    expect(ok(executionFailureSchema, { ...failure, retryAt: at(5) })).toBe(false);
  });
});

describe('createExecutionInputSchema (contract §7.8)', () => {
  const input = { agentProfileId: 'agent_1', projectId: 'prj_1', prompt: '  Fix the typos.  ' };

  it('trims the prompt and applies the defaults', () => {
    expect(createExecutionInputSchema.parse(input)).toEqual({
      agentProfileId: 'agent_1', projectId: 'prj_1', taskId: null, prompt: 'Fix the typos.', agents: [], timeoutSeconds: 900,
    });
  });

  it.each([60, 3600])('accepts a timeout of %i seconds', (timeoutSeconds) => {
    expect(ok(createExecutionInputSchema, { ...input, timeoutSeconds })).toBe(true);
  });

  it.each([
    ['no profile', without(input, 'agentProfileId')],
    ['no project', without(input, 'projectId')],
    ['a null project', { ...input, projectId: null }],
    ['a blank prompt', { ...input, prompt: '   ' }],
    ['a prompt over 20,000', { ...input, prompt: 'a'.repeat(20_001) }],
    ['a timeout under a minute', { ...input, timeoutSeconds: 59 }],
    ['a timeout over an hour', { ...input, timeoutSeconds: 3601 }],
    ['a fractional timeout', { ...input, timeoutSeconds: 90.5 }],
    ['tools chosen by the client', { ...input, allowedTools: ['Bash'] }],
    ['a folder chosen by the client', { ...input, localPath: '/srv' }],
    ['a status', { ...input, status: 'running' }],
  ])('rejects %s', (_, value) => {
    expect(ok(createExecutionInputSchema, value)).toBe(false);
  });
});

describe('paths', () => {
  it.each([
    ['/srv/projects/devpilot', '/srv/projects/devpilot'],
    ['  /srv/a b  ', '/srv/a b'],
    ['/srv/..hidden', '/srv/..hidden'],
    ['', null],
    ['   ', null],
    [null, null],
  ])('localPath accepts %j', (value, parsed) => {
    expect(nullableLocalPathInputSchema.parse(value)).toBe(parsed);
  });

  it.each(['projects/devpilot', './devpilot', '~/devpilot', '/srv/../etc', '/srv/..', '/srv/a\0b', `/${'a'.repeat(1024)}`])(
    'localPath rejects %j',
    (value) => {
      expect(ok(nullableLocalPathInputSchema, value)).toBe(false);
    },
  );

  it('project-relative paths stay inside the project', () => {
    for (const path of ['README.md', 'src/index.js', '..hidden/file']) expect(ok(projectRelativePathSchema, path)).toBe(true);
    for (const path of ['', '/etc/passwd', '../secret', 'src/../../secret', '..']) {
      expect(ok(projectRelativePathSchema, path)).toBe(false);
    }
  });
});

describe('list and events queries (contract §7.8)', () => {
  it('lists default to the newest first', () => {
    expect(listExecutionsQuerySchema.parse({})).toEqual({ page: 1, pageSize: 20, sortBy: 'createdAt', sortOrder: 'desc' });
  });

  it('accepts every filter', () => {
    const filters = { projectId: 'prj_1', agentProfileId: 'agent_1', taskId: 'tsk_1', status: 'running' };
    expect(listExecutionsQuerySchema.parse(filters)).toMatchObject(filters);
  });

  it.each([{ status: 'all' }, { sortBy: 'status' }, { q: 'text' }])('rejects %j', (query) => {
    expect(ok(listExecutionsQuerySchema, query)).toBe(false);
  });

  it('events start from the beginning, 100 at a time', () => {
    expect(listExecutionEventsQuerySchema.parse({})).toEqual({ after: 0, limit: 100 });
    expect(listExecutionEventsQuerySchema.parse({ after: '42', limit: '200' })).toEqual({ after: 42, limit: 200 });
  });

  it.each([{ after: '-1' }, { after: 'x' }, { limit: '0' }, { limit: '201' }, { page: '1' }])('events reject %j', (query) => {
    expect(ok(listExecutionEventsQuerySchema, query)).toBe(false);
  });

  it('requires an execution ID in the path', () => {
    expect(ok(executionIdParamsSchema, { executionId: 'exe_1' })).toBe(true);
    expect(ok(executionIdParamsSchema, { executionId: '' })).toBe(false);
  });
});

describe('agents of an execution (contract §7.8)', () => {
  const agent = (id) => ({ agentProfileId: id, agentProfileName: 'Reviewer', canEdit: false });
  const accepts = (agents) => ok(executionSchema, { ...execution, agents });

  it('are 0 to 6 different profiles with a name and nothing else', () => {
    const six = ['a', 'b', 'c', 'd', 'e', 'f'].map(agent);
    expect(accepts([])).toBe(true);
    expect(accepts(six)).toBe(true);
    expect(accepts([...six, agent('g')])).toBe(false);
    expect(accepts([agent('a'), agent('a')])).toBe(false);
    expect(accepts([without(agent('a'), 'agentProfileName')])).toBe(false);
    expect(accepts([without(agent('a'), 'canEdit')])).toBe(false);
    expect(accepts([{ ...agent('a'), instructions: 'private' }])).toBe(false);
  });
});

describe('execution events (contract §7.8)', () => {
  const event = (sequence, rest) => ({ sequence, createdAt: at(1), ...rest });
  const events = [
    event(1, { type: 'status_changed', status: 'running' }),
    event(2, { type: 'message', agentCall: null, text: 'Reading the README.' }),
    event(3, { type: 'tool_used', agentCall: 1, tool: 'edit', path: 'README.md', succeeded: true }),
    event(5, { type: 'action_denied', agentCall: 10, tool: 'read', path: null }),
    event(6, { type: 'agent_started', agentCall: 1, agentProfileId: 'agent_02J', text: 'Fix the bug.' }),
    event(7, { type: 'agent_finished', agentCall: 1, succeeded: true }),
  ];
  const page = { status: 'running', events, nextAfter: 7, hasMore: false };

  it('accepts one of each type, with gaps in the sequence', () => {
    expect(executionEventsPageSchema.parse(page)).toEqual(page);
  });

  it('an empty page keeps the position of the client', () => {
    expect(ok(executionEventsPageSchema, { ...page, events: [], nextAfter: 5 })).toBe(true);
  });

  it.each([
    ['an unknown type', event(1, { type: 'thinking', text: 'x' })],
    ['raw tool input', { ...events[2], input: { content: 'x' } }],
    ['a path outside the project', { ...events[3], path: '../secret' }],
    ['a command tool', { ...events[2], tool: 'bash' }],
    ['an empty message', { ...events[1], text: '' }],
    ['sequence 0', { ...events[0], sequence: 0 }],
  ])('rejects %s', (_, value) => {
    expect(ok(executionEventSchema, value)).toBe(false);
  });

  it('says of every step which start of an agent it belongs to, or null', () => {
    for (const step of [events[1], events[2], events[3]]) {
      for (const agentCall of [null, 1, 10]) expect(ok(executionEventSchema, { ...step, agentCall })).toBe(true);
      for (const agentCall of [undefined, 0, 11, 1.5, '1']) expect(ok(executionEventSchema, { ...step, agentCall })).toBe(false);
    }
    expect(ok(executionEventSchema, { ...events[0], agentCall: null })).toBe(false);
  });

  it('a start and an end of an agent have exactly their fields', () => {
    for (const event of [events[4], events[5]]) {
      expect(ok(executionEventSchema, { ...event, agentCall: null })).toBe(false);
      expect(ok(executionEventSchema, { ...event, agentCall: 11 })).toBe(false);
      expect(ok(executionEventSchema, { ...event, extra: 1 })).toBe(false);
      for (const field of Object.keys(event)) expect(ok(executionEventSchema, without(event, field)), field).toBe(false);
    }
    for (const text of ['', 'x'.repeat(20_001)]) expect(ok(executionEventSchema, { ...events[4], text })).toBe(false);
  });

  it.each([
    ['events out of order', { events: [events[1], events[0]], nextAfter: 1 }],
    ['a repeated sequence', { events: [events[0], events[0]], nextAfter: 1 }],
    ['a nextAfter that would skip or repeat events', { nextAfter: 3 }],
  ])('rejects %s', (_, change) => {
    expect(ok(executionEventsPageSchema, { ...page, ...change })).toBe(false);
  });

  it('the state of the worker is one boolean', () => {
    expect(ok(executionWorkerResponseSchema, { data: { running: true } })).toBe(true);
    expect(ok(executionWorkerResponseSchema, { data: { running: 'yes' } })).toBe(false);
    expect(ok(executionWorkerResponseSchema, { data: { running: true, pid: 1 } })).toBe(false);
    expect(() => z.toJSONSchema(executionWorkerResponseSchema)).not.toThrow();
  });

  it('responses are enveloped and convert to JSON Schema for OpenAPI', () => {
    expect(ok(executionResponseSchema, { data: execution })).toBe(true);
    expect(ok(executionEventsResponseSchema, { data: page })).toBe(true);
    expect(ok(executionDiffResponseSchema, { data: { diff: '', truncated: false } })).toBe(true);
    expect(ok(executionDiffResponseSchema, { data: { diff: 'a'.repeat(500_001), truncated: true } })).toBe(false);
    expect(
      ok(executionListResponseSchema, { data: [summary], meta: { page: 1, pageSize: 20, totalItems: 1, totalPages: 1 } }),
    ).toBe(true);
    for (const schema of [executionResponseSchema, executionListResponseSchema, executionEventsResponseSchema, executionDiffResponseSchema]) {
      expect(() => z.toJSONSchema(schema)).not.toThrow();
    }
  });
});
