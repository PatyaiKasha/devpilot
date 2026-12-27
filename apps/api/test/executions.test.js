// Agent Executions endpoints (contract §7.8, §8.10, ADR-005) against the
// `_test` database, through the real app with an injected actor. There is no
// worker: the tests write the states a worker would leave.
import {
  errorResponseSchema,
  executionDiffResponseSchema,
  executionEventsResponseSchema,
  executionListResponseSchema,
  executionResponseSchema,
  executionWorkerResponseSchema,
} from '@devpilot/contracts';
import { createDbClient } from '@devpilot/database';
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';

import { createActor } from '../src/auth/actor.js';
import { createExecutionRepository } from '../src/modules/executions/execution.repository.js';
import { createExecutionService } from '../src/modules/executions/execution.service.js';

import { createTestApp, TEST_DATABASE_URL } from './helpers.js';

// This file's own actors: no other test file sees their rows.
const OWNER = 'e8ec0000-0000-4000-8000-000000000001';
const OTHER_OWNER = 'e8ec0000-0000-4000-8000-000000000002';
const UNKNOWN_ID = 'e8ec0000-0000-4000-8000-0000000000ff';
const NOW = new Date('2026-12-23T10:00:00.000Z');
const BAD_IDS = [UNKNOWN_ID, 'not-a-uuid'];

const STATES = {
  queued: {},
  starting: { status: 'starting', startedAt: NOW },
  running: { status: 'running', startedAt: NOW },
  completed: { status: 'completed', startedAt: NOW, finishedAt: NOW },
  failed: { status: 'failed', startedAt: NOW, finishedAt: NOW, failureCode: 'timed_out', failureMessage: 'Too long.' },
  cancelled: { status: 'cancelled', cancelRequestedAt: NOW, finishedAt: NOW },
};

describe.skipIf(!TEST_DATABASE_URL)('Agent Executions API', () => {
  const db = TEST_DATABASE_URL ? createDbClient({ connectionString: TEST_DATABASE_URL }) : undefined;
  let app;
  let profile;
  let project;

  const cleanUp = async () => {
    const owners = { ownerId: { in: [OWNER, OTHER_OWNER] } };
    await db.agentExecution.deleteMany({ where: owners });
    await db.agentProfile.deleteMany({ where: owners });
    await db.knowledgeDocument.deleteMany({ where: owners });
    await db.task.deleteMany({ where: owners });
    await db.project.deleteMany({ where: owners });
  };

  const createProfile = (data = {}) =>
    db.agentProfile.create({
      data: { ownerId: OWNER, name: 'Reviewer', role: 'reviewer', instructions: 'Review.', capabilities: ['docs'], ...data },
    });
  const createProject = (data = {}) =>
    db.project.create({
      data: { ownerId: OWNER, name: 'App', instructions: 'Use ESM.', localPath: '/srv/projects/app', ...data },
    });
  const createTask = (data = {}) => db.task.create({ data: { ownerId: OWNER, title: 'Typos', position: 1000, ...data } });

  /** A stored execution, in a state only a worker could produce when needed. */
  const store = (data = {}) =>
    db.agentExecution.create({
      data: {
        ownerId: OWNER,
        agentProfileId: profile.id,
        agentProfileName: profile.name,
        projectId: project.id,
        projectName: project.name,
        prompt: 'Fix the typos.',
        inputSnapshot: { version: 1, secret: 'private instructions' },
        ...data,
      },
    });
  const addEvents = (executionId, ...events) =>
    db.executionEvent.createMany({
      data: events.map(([sequence, eventType, payload]) => ({ executionId, sequence, eventType, payload, createdAt: NOW })),
    });

  beforeEach(async () => {
    await cleanUp();
    app = await createTestApp({ authAdapter: { authenticate: async () => createActor(OWNER) } });
    profile = await createProfile();
    project = await createProject();
  });
  afterEach(() => app?.close());
  afterAll(async () => {
    if (db) await cleanUp();
    await db?.$disconnect();
  });

  const call = (method, url, payload) =>
    app.inject({ method, url: `/api/v1/executions${url}`, ...(payload === undefined ? {} : { payload }) });

  /** Asserts the status and the contract schema of the body, and returns the body. */
  function expectResponse(response, statusCode, schema) {
    expect(response.statusCode, response.body).toBe(statusCode);
    const body = response.json();
    expect(schema.safeParse(body).success, response.body).toBe(true);
    return body;
  }
  function expectError(response, statusCode, code) {
    const { error } = expectResponse(response, statusCode, errorResponseSchema);
    expect(error.code).toBe(code);
    return error;
  }

  const input = (overrides = {}) => ({
    agentProfileId: profile.id,
    projectId: project.id,
    prompt: '  Fix the typos.  ',
    ...overrides,
  });
  const count = () => db.agentExecution.count({ where: { ownerId: OWNER } });

  describe('POST /executions', () => {
    it('queues an execution with defaults and copies of the names', async () => {
      const { data } = expectResponse(await call('POST', '', input()), 201, executionResponseSchema);
      expect(data).toEqual({
        id: expect.any(String),
        agentProfileId: profile.id,
        agentProfileName: 'Reviewer',
        projectId: project.id,
        projectName: 'App',
        taskId: null,
        agents: [],
        adapter: 'claude_code',
        model: null,
        status: 'queued',
        prompt: 'Fix the typos.',
        timeoutSeconds: 900,
        result: null,
        changedFiles: [],
        commit: { state: 'unavailable', message: null, hash: null, failure: null, requestedAt: null, finishedAt: null, suggestion: { state: 'none', message: null } },
        failure: null,
        cancelRequestedAt: null,
        startedAt: null,
        finishedAt: null,
        createdAt: expect.any(String),
        updatedAt: expect.any(String),
      });
      expect((await db.agentExecution.findUnique({ where: { id: data.id } })).ownerId).toBe(OWNER);
    });

    it('stores what the agent will receive; later edits do not change it', async () => {
      const document = (data) =>
        db.knowledgeDocument.create({ data: { ownerId: OWNER, title: 'Rules', category: 'coding_rules', content: 'Be brief.', ...data } });
      const [linked, archived] = [await document(), await document({ title: 'Old', archivedAt: NOW })];
      await document({ title: 'Not linked' });
      await db.agentProfileKnowledgeDocument.createMany({
        data: [linked, archived].map(({ id }) => ({ agentProfileId: profile.id, knowledgeDocumentId: id })),
      });
      const task = await createTask({ projectId: project.id, description: 'In the README.' });

      const response = await call('POST', '', input({ taskId: task.id, timeoutSeconds: 60 }));
      const { data } = expectResponse(response, 201, executionResponseSchema);
      expect(data).toMatchObject({ taskId: task.id, timeoutSeconds: 60 });

      await db.agentProfile.update({ where: { id: profile.id }, data: { name: 'Renamed', instructions: 'Changed.' } });
      const stored = await db.agentExecution.findUnique({ where: { id: data.id } });
      expect(stored.inputSnapshot).toEqual({
        version: 1,
        profile: { name: 'Reviewer', role: 'reviewer', instructions: 'Review.', capabilities: ['docs'] },
        project: { name: 'App', instructions: 'Use ESM.', localPath: '/srv/projects/app' },
        knowledgeDocuments: [{ id: linked.id, title: 'Rules', category: 'coding_rules', content: 'Be brief.' }],
        task: { title: 'Typos', description: 'In the README.' },
      });
      const read = expectResponse(await call('GET', `/${data.id}`), 200, executionResponseSchema).data;
      expect(read.agentProfileName).toBe('Reviewer');
    });

    it('accepts a global task', async () => {
      const task = await createTask();
      const { data } = expectResponse(await call('POST', '', input({ taskId: task.id })), 201, executionResponseSchema);
      expect(data.taskId).toBe(task.id);
    });

    it.each(BAD_IDS)('reports every unknown reference together (%s)', async (id) => {
      const response = await call('POST', '', input({ agentProfileId: id, projectId: id, taskId: id }));
      const { details } = expectError(response, 422, 'INVALID_REFERENCE');
      expect(details.map(({ field, code }) => [field, code])).toEqual([
        ['agentProfileId', 'not_found'],
        ['projectId', 'not_found'],
        ['taskId', 'not_found'],
      ]);
      expect(await count()).toBe(0);
    });

    it("treats another owner's records as unknown", async () => {
      const response = await call(
        'POST',
        '',
        input({
          agentProfileId: (await createProfile({ ownerId: OTHER_OWNER })).id,
          projectId: (await createProject({ ownerId: OTHER_OWNER })).id,
          taskId: (await createTask({ ownerId: OTHER_OWNER })).id,
        }),
      );
      const { details } = expectError(response, 422, 'INVALID_REFERENCE');
      expect(details.map(({ code }) => code)).toEqual(['not_found', 'not_found', 'not_found']);
    });

    it('refuses an archived task and a task of another project', async () => {
      const archived = await createTask({ projectId: project.id, archivedAt: NOW });
      const foreign = await createTask({ projectId: (await createProject()).id });
      for (const [task, code] of [[archived, 'archived'], [foreign, 'other_project']]) {
        const { details } = expectError(await call('POST', '', input({ taskId: task.id })), 422, 'INVALID_REFERENCE');
        expect(details).toEqual([{ field: 'taskId', code, message: expect.any(String) }]);
      }
    });

    it('refuses a disabled profile, an archived project and a project without a folder', async () => {
      const disabled = await createProfile({ isEnabled: false });
      const archived = await createProject({ status: 'archived', archivedAt: NOW });
      const noFolder = await createProject({ localPath: null });
      expectError(await call('POST', '', input({ agentProfileId: disabled.id })), 422, 'AGENT_PROFILE_DISABLED');
      expectError(await call('POST', '', input({ projectId: archived.id })), 422, 'PROJECT_ARCHIVED');
      expectError(await call('POST', '', input({ projectId: noFolder.id })), 422, 'PROJECT_PATH_REQUIRED');
      expect(await count()).toBe(0);
    });

    it('waits for an edit in progress, and applies its result', async () => {
      const task = await createTask();
      const edits = [
        ['AGENT_PROFILE_DISABLED', (tx) => tx.agentProfile.update({ where: { id: profile.id }, data: { isEnabled: false } })],
        ['PROJECT_ARCHIVED', (tx) => tx.project.update({ where: { id: project.id }, data: { status: 'archived', archivedAt: NOW } })],
        ['INVALID_REFERENCE', (tx) => tx.task.update({ where: { id: task.id }, data: { archivedAt: NOW } })],
      ];
      for (const [code, edit] of edits) {
        let pending;
        await db.$transaction(async (tx) => {
          await edit(tx);
          pending = call('POST', '', input({ taskId: task.id }));
          // Long enough for the request to reach the lock before the edit is committed.
          await new Promise((resolve) => setTimeout(resolve, 300));
        });
        expectError(await pending, 422, code);
        await db.agentProfile.update({ where: { id: profile.id }, data: { isEnabled: true } });
        await db.project.update({ where: { id: project.id }, data: { status: 'active', archivedAt: null } });
      }
    });

    it('validates the body', async () => {
      for (const bad of [{ prompt: '   ' }, { timeoutSeconds: 59 }, { status: 'running' }, { localPath: '/etc' }, { agents: [] }]) {
        expectError(await call('POST', '', input(bad)), 400, 'VALIDATION_ERROR');
      }
    });
  });

  // The endpoint refuses `agents` until the worker can start them (contract
  // §21), so these tests create the execution through the service.
  describe('added agents (ADR-008)', () => {
    const create = (agents, overrides = {}) =>
      createExecutionService({ repository: createExecutionRepository(db) }).createExecution(createActor(OWNER), {
        ...input(overrides),
        taskId: null,
        timeoutSeconds: 1800,
        agents,
      });
    const add = ({ id }, canEdit = false) => ({ agentProfileId: id, canEdit });

    it('the endpoint does not accept them yet', async () => {
      const { details } = expectError(await call('POST', '', input({ agents: [add(await createProfile())] })), 400, 'VALIDATION_ERROR');
      expect(JSON.stringify(details)).toContain('agents');
      expect(await count()).toBe(0);
    });

    it('are returned in the order of the request, everywhere but in lists', async () => {
      const [developer, tester] = [await createProfile({ name: 'Developer' }), await createProfile({ name: 'Tester' })];
      const { id } = await create([add(tester), add(developer, true)]);
      await db.agentProfile.update({ where: { id: tester.id }, data: { name: 'Renamed' } });
      const agents = [
        { agentProfileId: tester.id, agentProfileName: 'Tester', canEdit: false },
        { agentProfileId: developer.id, agentProfileName: 'Developer', canEdit: true },
      ];
      expect(expectResponse(await call('GET', `/${id}`), 200, executionResponseSchema).data.agents).toEqual(agents);
      expect(expectResponse(await call('GET', ''), 200, executionListResponseSchema).data[0]).not.toHaveProperty('agents');
      const cancelled = expectResponse(await call('POST', `/${id}/cancel`), 200, executionResponseSchema).data;
      expect(cancelled).toMatchObject({ status: 'cancelled', agents });
    });

    it('get a snapshot of their own, which an older worker does not accept', async () => {
      const developer = await createProfile({ name: 'Developer', role: 'developer', instructions: 'Build.', capabilities: [] });
      const document = (title, data) =>
        db.knowledgeDocument.create({ data: { ownerId: OWNER, title, category: 'coding_rules', content: title, ...data } });
      const [main, own, archived] = [await document('Main'), await document('Own'), await document('Old', { archivedAt: NOW })];
      await db.agentProfileKnowledgeDocument.createMany({
        data: [[profile, main], [developer, own], [developer, archived]].map(([agent, { id }]) => ({
          agentProfileId: agent.id,
          knowledgeDocumentId: id,
        })),
      });
      const { id } = await create([add(developer, true)]);
      await db.agentProfile.update({ where: { id: developer.id }, data: { instructions: 'Changed.' } });

      const { inputSnapshot } = await db.agentExecution.findUnique({ where: { id } });
      expect(inputSnapshot).toEqual({
        version: 2,
        profile: { name: 'Reviewer', role: 'reviewer', instructions: 'Review.', capabilities: ['docs'] },
        project: { name: 'App', instructions: 'Use ESM.', localPath: '/srv/projects/app' },
        knowledgeDocuments: [{ id: main.id, title: 'Main', category: 'coding_rules', content: 'Main' }],
        task: null,
        agents: [
          {
            agentProfileId: developer.id,
            canEdit: true,
            profile: { name: 'Developer', role: 'developer', instructions: 'Build.', capabilities: [] },
            knowledgeDocuments: [{ id: own.id, title: 'Own', category: 'coding_rules', content: 'Own' }],
          },
        ],
      });
    });

    it('are reported by their place when they are unknown, with the other bad references', async () => {
      const foreign = await createProfile({ ownerId: OTHER_OWNER });
      const agents = [add(await createProfile()), add(foreign), add({ id: UNKNOWN_ID }), add({ id: 'not-a-uuid' })];
      await expect(create(agents, { projectId: UNKNOWN_ID })).rejects.toMatchObject({
        code: 'INVALID_REFERENCE',
        details: [
          { field: 'projectId', code: 'not_found' },
          { field: 'agents.1.agentProfileId', code: 'not_found' },
          { field: 'agents.2.agentProfileId', code: 'not_found' },
          { field: 'agents.3.agentProfileId', code: 'not_found' },
        ],
      });
      expect(await count()).toBe(0);
    });

    it('must be enabled', async () => {
      const agents = [add(await createProfile()), add(await createProfile({ isEnabled: false }))];
      await expect(create(agents)).rejects.toMatchObject({ code: 'AGENT_PROFILE_DISABLED' });
      expect(await count()).toBe(0);
    });
  });

  describe('GET /executions', () => {
    const list = async (query = '') => expectResponse(await call('GET', query), 200, executionListResponseSchema);
    const ids = ({ data }) => data.map(({ id }) => id);

    it('returns the newest first, without long fields, in pages', async () => {
      const day = (n) => new Date(Date.UTC(2026, 11, n));
      const [first, second, third] = [
        await store({ createdAt: day(1) }),
        await store({ createdAt: day(2), ...STATES.failed }),
        await store({ createdAt: day(3) }),
      ];
      await store({ ownerId: OTHER_OWNER });

      const all = await list();
      expect(ids(all)).toEqual([third.id, second.id, first.id]);
      expect(all.data[1].failure).toEqual({ code: 'timed_out', message: 'Too long.', retryAt: null });
      expect(all.data[0]).not.toHaveProperty('prompt');
      const page = await list('?page=2&pageSize=2&sortOrder=asc');
      expect(ids(page)).toEqual([third.id]);
      expect(page.meta).toEqual({ page: 2, pageSize: 2, totalItems: 3, totalPages: 2 });
    });

    it('filters by project, profile, task and status', async () => {
      const task = await createTask();
      const target = await store({
        projectId: (await createProject()).id,
        agentProfileId: (await createProfile()).id,
        taskId: task.id,
        ...STATES.completed,
      });
      await store();
      for (const query of [
        `projectId=${target.projectId}`,
        `agentProfileId=${target.agentProfileId}`,
        `taskId=${task.id}`,
        'status=completed',
      ]) {
        expect(ids(await list(`?${query}`)), query).toEqual([target.id]);
      }
      expect(ids(await list(`?taskId=${task.id}&status=queued`))).toEqual([]);
    });

    it.each(BAD_IDS)('answers unknown filter IDs (%s)', async (id) => {
      await store();
      expectError(await call('GET', `?projectId=${id}`), 404, 'PROJECT_NOT_FOUND');
      for (const field of ['agentProfileId', 'taskId']) {
        expect((await list(`?${field}=${id}`)).meta.totalItems).toBe(0);
      }
    });

    it("answers 404 for another owner's project and 400 for a bad query", async () => {
      const foreign = await createProject({ ownerId: OTHER_OWNER });
      expectError(await call('GET', `?projectId=${foreign.id}`), 404, 'PROJECT_NOT_FOUND');
      for (const query of ['?status=done', '?sortBy=status', '?q=x']) {
        expectError(await call('GET', query), 400, 'VALIDATION_ERROR');
      }
    });
  });

  describe('GET /executions/worker', () => {
    const isRunning = async () => expectResponse(await call('GET', '/worker'), 200, executionWorkerResponseSchema).data.running;
    /** Asks while another connection holds the advisory lock of `name`, as a worker does (apps/worker). */
    const whileLocked = (name) =>
      db.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${name}, 0))::text`;
        return isRunning();
      });

    it('is true exactly while the worker of this owner holds its lock', async () => {
      expect(await isRunning()).toBe(false);
      expect(await whileLocked(`devpilot-worker:${OWNER}`)).toBe(true);
      expect(await isRunning()).toBe(false);
    });

    it('does not take another lock for the worker', async () => {
      expect(await whileLocked(`devpilot-worker:${OTHER_OWNER}`)).toBe(false);
      expect(await whileLocked(OWNER)).toBe(false);
    });
  });

  it('answers 404 on every path for unknown, malformed and foreign IDs', async () => {
    const foreign = await store({ ownerId: OTHER_OWNER });
    for (const id of [...BAD_IDS, foreign.id]) {
      for (const [method, path, body] of [
        ['GET', ''], ['GET', '/events'], ['GET', '/diff'], ['POST', '/cancel'], ['POST', '/commit', { message: 'Fix' }],
      ]) {
        expectError(await call(method, `/${id}${path}`, body), 404, 'RESOURCE_NOT_FOUND');
      }
    }
    expect((await db.agentExecution.findUnique({ where: { id: foreign.id } })).status).toBe('queued');
  });

  it('returns a finished execution without the snapshot, folder, diff or owner', async () => {
    const { id } = await store({
      ...STATES.completed,
      model: 'claude-example',
      result: 'Done.',
      changedFiles: [{ path: 'README.md', change: 'modified' }],
      diff: 'the diff',
      baseCommit: 'abc123',
      changesTree: 'def456',
    });
    const response = await call('GET', `/${id}`);
    const { data } = expectResponse(response, 200, executionResponseSchema);
    expect(data).toMatchObject({
      status: 'completed',
      model: 'claude-example',
      result: 'Done.',
      // Stored before `ignored` existed.
      changedFiles: [{ path: 'README.md', change: 'modified', ignored: false }],
      commit: { state: 'available' },
      finishedAt: NOW.toISOString(),
    });
    for (const hidden of ['private instructions', 'the diff', 'abc123', 'def456', OWNER]) expect(response.body).not.toContain(hidden);
  });

  describe('GET /executions/:executionId/events', () => {
    const poll = async (id, query = '') =>
      expectResponse(await call('GET', `/${id}/events${query}`), 200, executionEventsResponseSchema).data;

    it('returns every event type in order, and continues from nextAfter', async () => {
      const { id } = await store(STATES.running);
      await addEvents(
        id,
        [5, 'action_denied', { tool: 'read', path: null }],
        [1, 'status_changed', { status: 'running' }],
        [2, 'message', { text: 'Looking.', raw: 'not for clients' }],
        [4, 'tool_used', { agentCall: 1, tool: 'edit', path: 'README.md', succeeded: true }],
        [3, 'agent_started', { agentCall: 1, agentProfileId: profile.id, text: 'Fix it.', raw: 'not for clients' }],
        [6, 'agent_finished', { agentCall: 1, succeeded: false }],
      );
      const first = await poll(id, '?limit=2');
      const createdAt = NOW.toISOString();
      expect(first).toEqual({
        status: 'running',
        events: [
          { sequence: 1, type: 'status_changed', createdAt, status: 'running' },
          { sequence: 2, type: 'message', createdAt, agentCall: null, text: 'Looking.' },
        ],
        nextAfter: 2,
        hasMore: true,
      });
      expect(await poll(id, `?limit=4&after=${first.nextAfter}`)).toEqual({
        status: 'running',
        events: [
          { sequence: 3, type: 'agent_started', createdAt, agentCall: 1, agentProfileId: profile.id, text: 'Fix it.' },
          { sequence: 4, type: 'tool_used', createdAt, agentCall: 1, tool: 'edit', path: 'README.md', succeeded: true },
          { sequence: 5, type: 'action_denied', createdAt, agentCall: null, tool: 'read', path: null },
          { sequence: 6, type: 'agent_finished', createdAt, agentCall: 1, succeeded: false },
        ],
        nextAfter: 6,
        hasMore: false,
      });
    });

    it('keeps `after` when nothing is new, even above the column range', async () => {
      const { id } = await store();
      expect(await poll(id)).toEqual({ status: 'queued', events: [], nextAfter: 0, hasMore: false });
      expect((await poll(id, '?after=9999999999')).nextAfter).toBe(9_999_999_999);
    });

    it('validates the query', async () => {
      const { id } = await store();
      for (const query of ['?after=-1', '?limit=0', '?limit=201']) {
        expectError(await call('GET', `/${id}/events${query}`), 400, 'VALIDATION_ERROR');
      }
    });
  });

  it('returns the diff only once the execution has finished', async () => {
    const diff = async (state) => {
      const { id } = await store({ ...STATES[state], diff: '--- a', diffTruncated: true });
      const response = await call('GET', `/${id}/diff`);
      await db.agentExecution.delete({ where: { id } });
      return expectResponse(response, 200, executionDiffResponseSchema).data;
    };
    expect(await diff('completed')).toEqual({ diff: '--- a', truncated: true });
    expect(await diff('failed')).toEqual({ diff: '--- a', truncated: true });
    expect(await diff('running')).toEqual({ diff: '', truncated: false });
  });

  describe('POST /executions/:executionId/cancel', () => {
    const cancel = (id) => call('POST', `/${id}/cancel`);

    it('cancels a queued execution at once and records an event', async () => {
      const { id } = await store();
      const { data } = expectResponse(await cancel(id), 200, executionResponseSchema);
      expect(data).toMatchObject({ status: 'cancelled', startedAt: null, finishedAt: data.cancelRequestedAt });
      const events = await db.executionEvent.findMany({ where: { executionId: id } });
      expect(events).toMatchObject([{ sequence: 1, eventType: 'status_changed', payload: { status: 'cancelled' } }]);
    });

    it.each(['starting', 'running'])('only stores the request for a %s execution, once', async (state) => {
      const { id } = await store(STATES[state]);
      const { data } = expectResponse(await cancel(id), 200, executionResponseSchema);
      expect(data).toMatchObject({ status: state, finishedAt: null, cancelRequestedAt: expect.any(String) });
      expect(expectResponse(await cancel(id), 200, executionResponseSchema).data).toEqual(data);
      expect(await db.executionEvent.count({ where: { executionId: id } })).toBe(0);
    });

    it.each(['completed', 'failed', 'cancelled'])('refuses a %s execution and leaves it as it is', async (state) => {
      const stored = await store(STATES[state]);
      expectError(await cancel(stored.id), 409, 'EXECUTION_FINISHED');
      expect(await db.agentExecution.findUnique({ where: { id: stored.id } })).toEqual(stored);
    });

    it('waits for a worker that is taking the execution, then only stores the request', async () => {
      const { id } = await store();
      let pending;
      await db.$transaction(async (tx) => {
        await tx.agentExecution.update({ where: { id }, data: STATES.starting });
        pending = cancel(id);
        // Long enough for the cancel to reach the lock; without one it would finish first.
        const winner = await Promise.race([pending, new Promise((resolve) => setTimeout(resolve, 300, 'waiting'))]);
        expect(winner).toBe('waiting');
      });
      const { data } = expectResponse(await pending, 200, executionResponseSchema);
      expect(data).toMatchObject({ status: 'starting', cancelRequestedAt: expect.any(String), finishedAt: null });
    });

    it('two cancels at the same time: one succeeds, one is refused', async () => {
      const { id } = await store();
      const responses = await Promise.all([cancel(id), cancel(id)]);
      expect(responses.map(({ statusCode }) => statusCode).sort()).toEqual([200, 409]);
      expect(await db.executionEvent.count({ where: { executionId: id } })).toBe(1);
    });
  });

  describe('POST /executions/:executionId/commit', () => {
    const commit = (id, payload = { message: '  Fix the typos\n\nMore ' }) => call('POST', `/${id}/commit`, payload);
    const CHANGES = { baseCommit: 'a'.repeat(40), changesTree: 'b'.repeat(40) };
    const REQUESTED = { ...CHANGES, commitState: 'requested', commitMessage: 'Fix', commitRequestedAt: NOW };
    const COMMITTED = { ...REQUESTED, commitState: 'committed', commitHash: 'c'.repeat(40), commitFinishedAt: NOW };
    const REFUSED = { ...REQUESTED, commitState: 'failed', commitFailureCode: 'head_moved', commitFailureMessage: 'Moved.', commitFinishedAt: NOW };

    it.each(['completed', 'failed', 'cancelled'])('stores the request for a %s execution', async (state) => {
      const { id } = await store({ ...STATES[state], ...CHANGES });
      const { data } = expectResponse(await commit(id), 200, executionResponseSchema);
      expect(data.status).toBe(state);
      expect(data.commit).toEqual({
        state: 'requested', message: 'Fix the typos\n\nMore', hash: null, failure: null, requestedAt: expect.any(String), finishedAt: null,
        suggestion: { state: 'none', message: null },
      });
      expect(expectResponse(await call('GET', `/${id}`), 200, executionResponseSchema).data).toEqual(data);
    });

    it('accepts a new request after a refusal, and forgets the refusal', async () => {
      const { id } = await store({ ...STATES.completed, ...REFUSED });
      const before = expectResponse(await call('GET', `/${id}`), 200, executionResponseSchema).data;
      expect(before.commit).toMatchObject({ state: 'failed', failure: { code: 'head_moved', message: 'Moved.' }, finishedAt: NOW.toISOString() });
      const { data } = expectResponse(await commit(id), 200, executionResponseSchema);
      expect(data.commit).toMatchObject({ state: 'requested', failure: null, finishedAt: null });
    });

    it.each([
      ['a queued execution', 'queued', {}, 'EXECUTION_NOT_FINISHED'],
      ['a running execution', 'running', {}, 'EXECUTION_NOT_FINISHED'],
      ['an execution without changes to commit', 'completed', {}, 'EXECUTION_NOT_COMMITTABLE'],
      ['a request that is open', 'completed', REQUESTED, 'EXECUTION_ALREADY_COMMITTED'],
      ['a commit that was made', 'completed', COMMITTED, 'EXECUTION_ALREADY_COMMITTED'],
    ])('refuses %s and leaves it as it is', async (_name, state, data, code) => {
      const stored = await store({ ...STATES[state], ...data });
      expectError(await commit(stored.id), 409, code);
      expect(await db.agentExecution.findUnique({ where: { id: stored.id } })).toEqual(stored);
    });

    it('returns the hash only once the commit was made', async () => {
      const read = async (data) => {
        const { id } = await store({ ...STATES.completed, ...data });
        return expectResponse(await call('GET', `/${id}`), 200, executionResponseSchema).data.commit;
      };
      expect(await read(COMMITTED)).toMatchObject({ state: 'committed', hash: COMMITTED.commitHash });
      expect(await read({ ...REQUESTED, commitHash: COMMITTED.commitHash })).toMatchObject({ state: 'requested', hash: null });
    });

    it('returns the suggested message, and stops believing one that nobody finished', async () => {
      const read = async (data) => {
        const { id } = await store({ ...STATES.completed, ...CHANGES, ...data });
        return expectResponse(await call('GET', `/${id}`), 200, executionResponseSchema).data.commit.suggestion;
      };
      const ago = (seconds) => new Date(Date.now() - seconds * 1000);
      expect(await read({ commitSuggestion: 'Fix two typos' })).toEqual({ state: 'ready', message: 'Fix two typos' });
      expect(await read({ suggestionPending: true, finishedAt: ago(90) })).toEqual({ state: 'writing', message: null });
      expect(await read({ suggestionPending: true, finishedAt: ago(121) })).toEqual({ state: 'none', message: null });
    });

    it('two requests at the same time: one succeeds, one is refused', async () => {
      const { id } = await store({ ...STATES.completed, ...CHANGES });
      const responses = await Promise.all([commit(id), commit(id)]);
      expect(responses.map(({ statusCode }) => statusCode).sort()).toEqual([200, 409]);
    });

    it('validates the body', async () => {
      const { id } = await store({ ...STATES.completed, ...CHANGES });
      for (const payload of [{}, { message: ' ' }, { message: 'a\0b' }, { message: 'Fix', push: true }]) {
        expectError(await commit(id, payload), 400, 'VALIDATION_ERROR');
      }
    });
  });

  describe('DELETE /tasks/:taskId with executions (D-025)', () => {
    const deleteTask = (id) => app.inject({ method: 'DELETE', url: `/api/v1/tasks/${id}` });

    it.each(['completed', 'failed', 'cancelled'])('keeps a %s execution, without the task', async (state) => {
      const task = await createTask();
      const stored = await store({ ...STATES[state], taskId: task.id });
      expect((await deleteTask(task.id)).statusCode).toBe(204);
      const { data } = expectResponse(await call('GET', `/${stored.id}`), 200, executionResponseSchema);
      expect(data).toMatchObject({ status: state, taskId: null, prompt: 'Fix the typos.' });
    });

    it.each(['queued', 'starting', 'running'])('answers 409 TASK_IN_USE for a %s execution', async (state) => {
      const task = await createTask();
      await store({ ...STATES.completed, taskId: task.id });
      const stored = await store({ ...STATES[state], taskId: task.id });
      expectError(await deleteTask(task.id), 409, 'TASK_IN_USE');
      expect((await db.agentExecution.findUnique({ where: { id: stored.id } })).taskId).toBe(task.id);
    });

    it('is not blocked by an unfinished execution of another task', async () => {
      const task = await createTask();
      await store({ taskId: (await createTask({ title: 'Other' })).id });
      expect((await deleteTask(task.id)).statusCode).toBe(204);
    });

    it('waits for an execution that is being created and then answers 409 TASK_IN_USE', async () => {
      const task = await createTask();
      let pending;
      await db.$transaction(async (tx) => {
        // Creating an execution share-locks its task; the deletion must wait for it.
        await tx.$queryRaw`SELECT id FROM tasks WHERE id = ${task.id}::uuid FOR SHARE`;
        pending = deleteTask(task.id);
        await new Promise((resolve) => {
          setTimeout(resolve, 300);
        });
        await tx.agentExecution.create({
          data: {
            ownerId: OWNER,
            agentProfileId: profile.id,
            agentProfileName: profile.name,
            projectId: project.id,
            projectName: project.name,
            taskId: task.id,
            prompt: 'Racing',
            inputSnapshot: { version: 1 },
          },
        });
      });
      expectError(await pending, 409, 'TASK_IN_USE');
    });
  });
});
