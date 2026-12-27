// The `agent_executions` and `execution_events` tables and
// `projects.local_path` (architecture §8.1, contract §7.8, ADR-005) against the
// test database: defaults, CHECK constraints compared with the contract, the
// one-active rule, foreign keys and indexes.
import {
  EXECUTION_ADAPTERS,
  EXECUTION_COMMIT_FAILURE_CODES,
  EXECUTION_EVENT_TYPES,
  EXECUTION_FAILURE_CODES,
  EXECUTION_LIMITS,
  EXECUTION_STATUSES,
} from '@devpilot/contracts';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createDbClient } from '../src/index.js';
import { getTestDatabaseUrl } from '../src/testing.js';

const url = getTestDatabaseUrl();
// This file's own owners, so parallel test files never see their rows.
const OWNER_ID = '7ab1e000-0000-4000-8000-000000000007';
const OTHER_OWNER_ID = '7ab1e000-0000-4000-8000-000000000008';
const UNKNOWN_ID = '7ab1e000-0000-4000-8000-0000000000ff';
const NOW = new Date('2026-12-23T10:00:00.000Z');

describe.skipIf(!url)('agent execution tables', () => {
  const db = url ? createDbClient({ connectionString: url }) : undefined;
  const owners = { ownerId: { in: [OWNER_ID, OTHER_OWNER_ID] } };
  let references;

  const cleanUp = async () => {
    await db.agentExecution.deleteMany({ where: owners });
    await db.agentProfile.deleteMany({ where: owners });
    await db.task.deleteMany({ where: owners });
    await db.project.deleteMany({ where: owners });
  };
  beforeEach(async () => {
    await cleanUp();
    const project = await db.project.create({ data: { ownerId: OWNER_ID, name: 'Project' } });
    const profile = await db.agentProfile.create({
      data: { ownerId: OWNER_ID, name: 'Reviewer', role: 'reviewer', instructions: 'Review.' },
    });
    references = { projectId: project.id, agentProfileId: profile.id };
  });
  afterAll(async () => {
    if (db) await cleanUp();
    await db?.$disconnect();
  });

  const create = (data) =>
    db.agentExecution.create({
      data: {
        ownerId: OWNER_ID,
        ...references,
        agentProfileName: 'Reviewer',
        projectName: 'Project',
        prompt: 'Fix the typos.',
        inputSnapshot: { profile: { role: 'reviewer' } },
        ...data,
      },
    });
  const failed = { status: 'failed', failureCode: 'timed_out', failureMessage: 'Too long.', startedAt: NOW, finishedAt: NOW };
  const valid = {
    queued: {},
    starting: { status: 'starting', startedAt: NOW },
    running: { status: 'running', startedAt: NOW },
    completed: { status: 'completed', startedAt: NOW, finishedAt: NOW },
    failed,
    cancelled: { status: 'cancelled', cancelRequestedAt: NOW, finishedAt: NOW },
  };
  const committable = { ...valid.completed, baseCommit: 'a'.repeat(40), changesTree: 'b'.repeat(40) };
  const requested = { ...committable, commitState: 'requested', commitMessage: 'Fix', commitRequestedAt: NOW };
  const committed = { ...requested, commitState: 'committed', commitHash: 'c'.repeat(40), commitFinishedAt: NOW };
  const refused = { ...requested, commitState: 'failed', commitFailureCode: 'head_moved', commitFailureMessage: 'Moved.', commitFinishedAt: NOW };
  /** The quoted values of a CHECK constraint, as PostgreSQL stores it. */
  const checkValues = async (name) => {
    const [row] = await db.$queryRaw`SELECT pg_get_constraintdef(oid) AS def FROM pg_constraint WHERE conname = ${name}`;
    return [...row.def.matchAll(/'([^']+)'/g)].map((match) => match[1]);
  };

  it('creates a queued execution with server defaults', async () => {
    expect(await create({})).toMatchObject({
      status: 'queued',
      adapter: 'claude_code',
      taskId: null,
      model: null,
      timeoutSeconds: EXECUTION_LIMITS.TIMEOUT_SECONDS_DEFAULT,
      baseCommit: null,
      result: null,
      changedFiles: [],
      diff: '',
      diffTruncated: false,
      failureCode: null,
      failureMessage: null,
      retryAt: null,
      cancelRequestedAt: null,
      startedAt: null,
      finishedAt: null,
      createdAt: expect.any(Date),
      updatedAt: expect.any(Date),
    });
  });

  it('allows exactly the enum values of the contract', async () => {
    expect(await checkValues('agent_executions_status_check')).toEqual(EXECUTION_STATUSES);
    expect(await checkValues('agent_executions_adapter_check')).toEqual(EXECUTION_ADAPTERS);
    expect(await checkValues('agent_executions_failure_code_check')).toEqual(EXECUTION_FAILURE_CODES);
    // `available` and `unavailable` are not stored: they follow from the tree.
    expect(await checkValues('agent_executions_commit_state_check')).toEqual(['requested', 'committed', 'failed']);
    expect(await checkValues('agent_executions_commit_failure_code_check')).toEqual(EXECUTION_COMMIT_FAILURE_CODES);
    expect(await checkValues('execution_events_event_type_check')).toEqual(EXECUTION_EVENT_TYPES);
  });

  it.each(EXECUTION_STATUSES)('accepts a consistent %s execution', async (status) => {
    await expect(create(valid[status])).resolves.toMatchObject({ status });
  });

  it('accepts a failure before the worker took the execution, and a reset time for the plan limit', async () => {
    await expect(create({ ...failed, startedAt: null })).resolves.toBeTruthy();
    await expect(create({ ...failed, failureCode: 'plan_limit_reached', retryAt: NOW })).resolves.toBeTruthy();
  });

  it.each([
    ['an unknown status', { status: 'paused' }, /status_check/],
    ['an unknown adapter', { adapter: 'codex' }, /adapter_check/],
    ['an unknown failure code', { ...failed, failureCode: 'boom' }, /failure_code_check/],
    ['a failed execution without a code', { ...failed, failureCode: null }, /failure_check/],
    ['a failed execution without a message', { ...failed, failureMessage: null }, /failure_check/],
    ['a completed execution with a failure', { ...failed, status: 'completed' }, /failure_check/],
    ['a reset time for another failure', { ...failed, retryAt: NOW }, /retry_at_check/],
    ['a reset time without a failure', { retryAt: NOW }, /retry_at_check/],
    ['a queued execution that started', { startedAt: NOW }, /started_at_check/],
    ['a running execution that did not start', { status: 'running' }, /started_at_check/],
    ['a running execution that finished', { ...valid.running, finishedAt: NOW }, /finished_at_check/],
    ['a completed execution that did not finish', { ...valid.completed, finishedAt: null }, /finished_at_check/],
    ['a cancelled execution nobody cancelled', { ...valid.cancelled, cancelRequestedAt: null }, /cancel_requested_at_check/],
    ['a timeout under the limit', { timeoutSeconds: EXECUTION_LIMITS.TIMEOUT_SECONDS_MIN - 1 }, /timeout_seconds_check/],
    ['a timeout over the limit', { timeoutSeconds: EXECUTION_LIMITS.TIMEOUT_SECONDS_MAX + 1 }, /timeout_seconds_check/],
    ['a snapshot that is not an object', { inputSnapshot: [] }, /json_check/],
    ['changed files that are not an array', { changedFiles: {} }, /json_check/],
  ])('rejects %s', async (_case, data, constraint) => {
    await expect(create(data)).rejects.toThrow(constraint);
  });

  it.each([
    ['none', committable],
    ['requested', requested],
    ['about to be made', { ...requested, commitHash: 'c'.repeat(40) }],
    ['made', committed],
    ['refused', refused],
    ['with a suggested message', { ...requested, commitSuggestion: 'Fix' }],
    ['with a suggestion being written', { ...committable, suggestionPending: true }],
  ])('accepts a consistent commit: %s', async (_case, data) => {
    await expect(create(data)).resolves.toBeTruthy();
  });

  it.each([
    ['a tree of an execution that has not finished', { ...valid.running, baseCommit: 'a', changesTree: 'b' }, /changes_tree_check/],
    ['a tree without a base commit', { ...committable, baseCommit: null }, /changes_tree_check/],
    ['an unknown commit state', { ...requested, commitState: 'available' }, /commit_state_check/],
    ['an unknown commit failure code', { ...refused, commitFailureCode: 'boom' }, /commit_failure_code_check/],
    ['a request without a message', { ...requested, commitMessage: null }, /commit_request_check/],
    ['a request without a time', { ...requested, commitRequestedAt: null }, /commit_request_check/],
    ['a request without a tree', { ...requested, changesTree: null }, /commit_request_check/],
    ['a message without a request', { ...committable, commitMessage: 'Fix' }, /commit_request_check/],
    ['a refused commit without a code', { ...refused, commitFailureCode: null }, /commit_failure_check/],
    ['a refused commit without a message', { ...refused, commitFailureMessage: null }, /commit_failure_check/],
    ['a made commit with a failure', { ...refused, commitState: 'committed', commitHash: 'c' }, /commit_failure_check/],
    ['an open request that finished', { ...requested, commitFinishedAt: NOW }, /commit_finished_at_check/],
    ['a made commit that did not finish', { ...committed, commitFinishedAt: null }, /commit_finished_at_check/],
    ['a made commit without a hash', { ...committed, commitHash: null }, /commit_hash_check/],
    ['a refused commit with a hash', { ...refused, commitHash: 'c' }, /commit_hash_check/],
    ['a suggestion without a tree', { ...valid.completed, commitSuggestion: 'Fix' }, /commit_suggestion_check/],
    ['a pending suggestion without a tree', { suggestionPending: true }, /commit_suggestion_check/],
    ['a pending suggestion with a text', { ...committable, suggestionPending: true, commitSuggestion: 'Fix' }, /commit_suggestion_check/],
    ['a hash without a request', { ...committable, commitHash: 'c' }, /commit_hash_check/],
  ])('rejects %s', async (_case, data, constraint) => {
    await expect(create(data)).rejects.toThrow(constraint);
  });

  it('accepts the timeout limits of the contract', async () => {
    await expect(create({ timeoutSeconds: EXECUTION_LIMITS.TIMEOUT_SECONDS_MIN })).resolves.toBeTruthy();
    await expect(create({ timeoutSeconds: EXECUTION_LIMITS.TIMEOUT_SECONDS_MAX })).resolves.toBeTruthy();
  });

  it('allows one active execution per owner, beside any number of queued and finished ones', async () => {
    for (const status of ['queued', 'queued', 'completed', 'failed', 'running']) await create(valid[status]);
    await expect(create(valid.starting)).rejects.toMatchObject({ code: 'P2002' });
    await expect(create(valid.running)).rejects.toMatchObject({ code: 'P2002' });
    await expect(create({ ...valid.running, ownerId: OTHER_OWNER_ID })).resolves.toBeTruthy();

    await db.agentExecution.updateMany({ where: { ownerId: OWNER_ID, status: 'running' }, data: valid.completed });
    await expect(create(valid.starting)).resolves.toBeTruthy();
  });

  it.each([
    ['project', { projectId: UNKNOWN_ID }, /agent_executions_project_id_fkey/],
    ['agent profile', { agentProfileId: UNKNOWN_ID }, /agent_executions_agent_profile_id_fkey/],
    ['task', { taskId: UNKNOWN_ID }, /agent_executions_task_id_fkey/],
  ])('rejects an unknown %s', async (_case, data, constraint) => {
    await expect(create(data)).rejects.toThrow(constraint);
  });

  it('keeps the project and profile of an execution (RESTRICT)', async () => {
    await create();
    await expect(db.project.delete({ where: { id: references.projectId } })).rejects.toThrow(/project_id_fkey/);
    await expect(db.agentProfile.delete({ where: { id: references.agentProfileId } })).rejects.toThrow(/profile_id_fkey/);
  });

  it('outlives its task (SET NULL, D-025)', async () => {
    const task = await db.task.create({ data: { ownerId: OWNER_ID, title: 'Task', position: 1000 } });
    const { id } = await create({ taskId: task.id });
    await db.task.delete({ where: { id: task.id } });
    expect(await db.agentExecution.findUnique({ where: { id } })).toMatchObject({ taskId: null, prompt: expect.any(String) });
  });

  describe('added agents', () => {
    const createProfile = (name) =>
      db.agentProfile.create({ data: { ownerId: OWNER_ID, name, role: 'developer', instructions: 'Work.' } });
    const agent = (profile, position) => ({ position, agentProfileId: profile.id, agentProfileName: profile.name, canEdit: true });
    const addTo = (execution, data) => db.agentExecutionAgent.create({ data: { executionId: execution.id, ...data } });

    it('keep their place, and go with their execution', async () => {
      const [first, second] = [await createProfile('A'), await createProfile('B')];
      const { id } = await create({ agents: { create: [agent(first, 1), { ...agent(second, 0), canEdit: false }] } });
      const rows = await db.agentExecutionAgent.findMany({ where: { executionId: id }, orderBy: { position: 'asc' } });
      expect(rows).toMatchObject([{ agentProfileName: 'B', canEdit: false }, { agentProfileName: 'A', canEdit: true }]);

      await db.agentExecution.delete({ where: { id } });
      expect(await db.agentExecutionAgent.count({ where: { executionId: id } })).toBe(0);
    });

    it('are at most as many as the contract allows, each one once', async () => {
      const [first, second] = [await createProfile('A'), await createProfile('B')];
      const execution = await create();
      await addTo(execution, agent(first, EXECUTION_LIMITS.AGENTS_MAX - 1));
      for (const position of [-1, EXECUTION_LIMITS.AGENTS_MAX]) {
        await expect(addTo(execution, agent(second, position))).rejects.toThrow(/position_check/);
      }
      await expect(addTo(execution, agent(first, 0))).rejects.toMatchObject({ code: 'P2002' });
      await expect(addTo(execution, agent(second, EXECUTION_LIMITS.AGENTS_MAX - 1))).rejects.toMatchObject({ code: 'P2002' });
      await expect(addTo(await create(), agent(first, 0))).resolves.toBeTruthy();
    });

    it('keep their profile (RESTRICT), which must exist', async () => {
      const profile = await createProfile('A');
      const execution = await create({ agents: { create: [agent(profile, 0)] } });
      await expect(db.agentProfile.delete({ where: { id: profile.id } })).rejects.toThrow(/agent_execution_agents_agent_profile_id_fkey/);
      await expect(addTo(execution, agent({ id: UNKNOWN_ID, name: 'C' }, 1))).rejects.toThrow(/agent_execution_agents_agent_profile_id_fkey/);
    });
  });

  describe('events', () => {
    const event = (executionId, sequence, data) => ({
      executionId, sequence, eventType: 'message', payload: { text: 'Hello' }, ...data,
    });

    it('stores one event per sequence number and deletes them with the execution', async () => {
      const { id } = await create({});
      await db.executionEvent.createMany({ data: [event(id, 2), event(id, 1)] });
      await expect(db.executionEvent.create({ data: event(id, 2) })).rejects.toMatchObject({ code: 'P2002' });
      const rows = await db.executionEvent.findMany({ where: { executionId: id }, orderBy: { sequence: 'asc' } });
      expect(rows).toMatchObject([{ sequence: 1, payload: { text: 'Hello' } }, { sequence: 2 }]);

      await db.agentExecution.delete({ where: { id } });
      expect(await db.executionEvent.count({ where: { executionId: id } })).toBe(0);
    });

    it.each([
      ['an unknown type', 1, { eventType: 'thinking' }, /event_type_check/],
      ['sequence 0', 0, {}, /sequence_check/],
      ['a payload that is not an object', 1, { payload: 'text' }, /payload_check/],
    ])('rejects %s', async (_case, sequence, data, constraint) => {
      const { id } = await create({});
      await expect(db.executionEvent.create({ data: event(id, sequence, data) })).rejects.toThrow(constraint);
    });

    it('rejects an event of an unknown execution', async () => {
      await expect(db.executionEvent.create({ data: event(UNKNOWN_ID, 1) })).rejects.toThrow(/execution_id_fkey/);
    });
  });

  it('indexes the list, the queue and the foreign keys', async () => {
    const rows = await db.$queryRaw`SELECT indexdef FROM pg_indexes WHERE tablename = 'agent_executions'`;
    const columns = rows.map(({ indexdef }) => indexdef.match(/USING btree \((.+?)\)/)[1]);
    expect(columns).toEqual(
      expect.arrayContaining(['owner_id, created_at', 'status, created_at', 'agent_profile_id', 'project_id', 'task_id', 'owner_id, commit_requested_at']),
    );
  });

  it('a project has no folder until one is set', async () => {
    const project = await db.project.findUnique({ where: { id: references.projectId } });
    expect(project.localPath).toBeNull();
    await expect(
      db.project.update({ where: { id: project.id }, data: { localPath: '/srv/projects/devpilot' } }),
    ).resolves.toMatchObject({ localPath: '/srv/projects/devpilot' });
  });
});
