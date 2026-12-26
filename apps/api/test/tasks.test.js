// Tasks endpoints (contract §7.2, §8.2, G-03, G-06, G-07, G-09, G-10, G-12)
// against the `_test` database, through the real app with an injected actor.
import { errorResponseSchema, taskListResponseSchema, taskResponseSchema } from '@devpilot/contracts';
import { createDbClient } from '@devpilot/database';
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';

import { createActor } from '../src/auth/actor.js';

import { createTestApp, TEST_DATABASE_URL } from './helpers.js';

// This file's own actors: no other test file sees their rows.
const OWNER = '7a5c0000-0000-4000-8000-000000000001';
const OTHER_OWNER = '7a5c0000-0000-4000-8000-000000000002';
const UNKNOWN_ID = '7a5c0000-0000-4000-8000-0000000000ff';

const actorAdapter = (id) => ({ authenticate: async () => createActor(id) });

describe.skipIf(!TEST_DATABASE_URL)('Tasks API', () => {
  const db = TEST_DATABASE_URL ? createDbClient({ connectionString: TEST_DATABASE_URL }) : undefined;
  let app;

  // Tasks first: they reference projects through a RESTRICT foreign key.
  const cleanUp = async () => {
    const owners = { ownerId: { in: [OWNER, OTHER_OWNER] } };
    await db.task.deleteMany({ where: owners });
    await db.project.deleteMany({ where: owners });
  };

  beforeEach(async () => {
    await cleanUp();
    app = await createTestApp({ authAdapter: actorAdapter(OWNER) });
  });
  afterEach(() => app?.close());
  afterAll(async () => {
    await cleanUp();
    await db?.$disconnect();
  });

  const call = (method, url, payload) =>
    app.inject({ method, url: `/api/v1${url}`, ...(payload === undefined ? {} : { payload }) });

  /** Asserts the status and the contract schema of the body, and returns the body. */
  function expectResponse(response, statusCode, schema) {
    expect(response.statusCode, response.body).toBe(statusCode);
    const body = response.json();
    expect(schema.safeParse(body).success, response.body).toBe(true);
    return body;
  }

  function expectError(response, statusCode, code) {
    const body = expectResponse(response, statusCode, errorResponseSchema);
    expect(body.error.code).toBe(code);
    return body.error;
  }

  async function createTask(payload) {
    return expectResponse(await call('POST', '/tasks', payload), 201, taskResponseSchema).data;
  }

  const createProject = (data = {}) => db.project.create({ data: { ownerId: OWNER, name: 'Project', ...data } });
  const archivedProject = () =>
    createProject({ name: 'Archived', status: 'archived', archivedAt: new Date('2026-12-01T10:00:00.000Z') });

  describe('POST /tasks', () => {
    it('creates a global todo task with defaults at position 1000 (G-12)', async () => {
      const task = await createTask({ title: '  Write tests  ' });
      expect(task).toEqual({
        id: expect.any(String),
        projectId: null,
        title: 'Write tests',
        description: null,
        status: 'todo',
        priority: 'medium',
        dueDate: null,
        labels: [],
        jiraUrl: null,
        position: 1000,
        createdAt: expect.any(String),
        updatedAt: expect.any(String),
        archivedAt: null,
      });
      expect((await db.task.findUnique({ where: { id: task.id } })).ownerId).toBe(OWNER);
    });

    it('stores every editable field; the due date stays the same calendar date', async () => {
      const project = await createProject();
      const task = await createTask({
        projectId: project.id,
        title: 'Full',
        description: '   ',
        priority: 'urgent',
        dueDate: '2026-12-31',
        labels: [' backend ', 'api'],
      });
      expect(task).toMatchObject({
        projectId: project.id,
        description: null,
        priority: 'urgent',
        dueDate: '2026-12-31',
        labels: ['backend', 'api'],
      });
      const stored = await db.task.findUnique({ where: { id: task.id } });
      expect(stored.dueDate.toISOString()).toBe('2026-12-31T00:00:00.000Z');
    });

    it('appends to its own scope: max non-archived position + 1000 (G-12)', async () => {
      const project = await createProject();
      const first = await createTask({ title: 'P1', projectId: project.id });
      const second = await createTask({ title: 'P2', projectId: project.id });
      expect([first.position, second.position]).toEqual([1000, 2000]);
      // The global scope and other owners do not count.
      expect((await createTask({ title: 'G1' })).position).toBe(1000);
      await db.task.create({ data: { ownerId: OTHER_OWNER, title: 'Theirs', position: 9000 } });
      expect((await createTask({ title: 'G2' })).position).toBe(2000);
      // Archived tasks do not count either.
      await call('POST', `/tasks/${second.id}/archive`);
      expect((await createTask({ title: 'P3', projectId: project.id })).position).toBe(2000);
    });

    it('gives concurrent creates in one scope distinct positions', async () => {
      const responses = await Promise.all(
        Array.from({ length: 5 }, (_, index) => call('POST', '/tasks', { title: `Parallel ${index}` })),
      );
      const positions = responses.map((response) => response.json().data.position);
      expect(positions.toSorted((a, b) => a - b)).toEqual([1000, 2000, 3000, 4000, 5000]);
    });

    it.each([
      ['an unknown project', () => UNKNOWN_ID],
      ['a malformed project ID', () => 'not-a-uuid'],
      ["another owner's project", async () => (await db.project.create({ data: { ownerId: OTHER_OWNER, name: 'X' } })).id],
    ])('answers 404 PROJECT_NOT_FOUND for %s', async (_case, projectId) => {
      expectError(await call('POST', '/tasks', { title: 'T', projectId: await projectId() }), 404, 'PROJECT_NOT_FOUND');
      expect(await db.task.count({ where: { ownerId: OWNER } })).toBe(0);
    });

    it('answers 422 PROJECT_ARCHIVED for an archived project', async () => {
      const project = await archivedProject();
      expectError(await call('POST', '/tasks', { title: 'T', projectId: project.id }), 422, 'PROJECT_ARCHIVED');
      expect(await db.task.count({ where: { ownerId: OWNER } })).toBe(0);
    });

    it('waits for a concurrent project archive and then answers 422 PROJECT_ARCHIVED', async () => {
      const project = await createProject();
      let pending;
      await db.$transaction(async (tx) => {
        // The archive holds the project row; the create must wait for it.
        await tx.project.update({ where: { id: project.id }, data: { status: 'archived', archivedAt: new Date() } });
        pending = call('POST', '/tasks', { title: 'Racing', projectId: project.id });
        await new Promise((resolve) => {
          setTimeout(resolve, 300);
        });
      });
      expectError(await pending, 422, 'PROJECT_ARCHIVED');
      expect(await db.task.count({ where: { ownerId: OWNER } })).toBe(0);
    });

    it.each([
      ['a missing title', {}],
      ['a whitespace-only title', { title: '   ' }],
      ['a status', { title: 'T', status: 'done' }],
      ['a position', { title: 'T', position: 5 }],
      ['an unknown priority', { title: 'T', priority: 'critical' }],
      ['a timestamp as due date', { title: 'T', dueDate: '2026-12-31T00:00:00.000Z' }],
      ['duplicate labels', { title: 'T', labels: ['a', ' a '] }],
    ])('rejects %s with 400 VALIDATION_ERROR', async (_case, payload) => {
      expectError(await call('POST', '/tasks', payload), 400, 'VALIDATION_ERROR');
      expect(await db.task.count({ where: { ownerId: OWNER } })).toBe(0);
    });
  });

  describe('GET /tasks/:taskId', () => {
    it('returns the task, archived ones too (G-06)', async () => {
      const task = await createTask({ title: 'One' });
      expect(expectResponse(await call('GET', `/tasks/${task.id}`), 200, taskResponseSchema).data).toEqual(task);
      const archived = expectResponse(await call('POST', `/tasks/${task.id}/archive`), 200, taskResponseSchema).data;
      expect(expectResponse(await call('GET', `/tasks/${task.id}`), 200, taskResponseSchema).data).toEqual(archived);
    });

    it.each([
      ['an unknown ID', UNKNOWN_ID],
      ['a malformed ID', 'not-a-uuid'],
    ])('answers 404 RESOURCE_NOT_FOUND for %s', async (_case, id) => {
      expectError(await call('GET', `/tasks/${id}`), 404, 'RESOURCE_NOT_FOUND');
    });

    it("answers 404 for another owner's task, on every route", async () => {
      const foreign = await db.task.create({ data: { ownerId: OTHER_OWNER, title: 'Theirs', position: 1000 } });
      expectError(await call('GET', `/tasks/${foreign.id}`), 404, 'RESOURCE_NOT_FOUND');
      expectError(await call('PATCH', `/tasks/${foreign.id}`, { title: 'Mine' }), 404, 'RESOURCE_NOT_FOUND');
      expectError(await call('PATCH', `/tasks/${foreign.id}/status`, { status: 'done' }), 404, 'RESOURCE_NOT_FOUND');
      expectError(await call('POST', `/tasks/${foreign.id}/archive`), 404, 'RESOURCE_NOT_FOUND');
      expectError(await call('DELETE', `/tasks/${foreign.id}`), 404, 'RESOURCE_NOT_FOUND');
      expect(await db.task.findUnique({ where: { id: foreign.id } })).toMatchObject({
        title: 'Theirs',
        status: 'todo',
        archivedAt: null,
      });
    });
  });

  describe('GET /tasks', () => {
    const list = async (query = '') => expectResponse(await call('GET', `/tasks${query}`), 200, taskListResponseSchema);
    const titles = async (query) => (await list(query)).data.map((task) => task.title);

    /** Fixed `updatedAt`, so the default order does not depend on request timing. */
    async function touch(task, minute) {
      await db.task.update({
        where: { id: task.id },
        data: { updatedAt: new Date(`2026-12-01T10:${String(minute).padStart(2, '0')}:00.000Z`) },
      });
    }

    async function seedList() {
      const project = await createProject({ name: 'Website' });
      const tasks = {
        a: await createTask({ title: 'Alpha', projectId: project.id, priority: 'low', dueDate: '2026-12-10' }),
        b: await createTask({ title: 'Beta', description: 'Fix the LOGIN form', priority: 'urgent', dueDate: '2026-12-20' }),
        c: await createTask({ title: 'Gamma login', projectId: project.id, priority: 'high' }),
        d: await createTask({ title: 'Delta', priority: 'medium', dueDate: '2026-12-15' }),
        e: await createTask({ title: 'Archived', projectId: project.id, priority: 'urgent' }),
      };
      await call('PATCH', `/tasks/${tasks.c.id}/status`, { status: 'in_progress' });
      await call('POST', `/tasks/${tasks.e.id}/archive`);
      for (const [key, minute] of [['a', 1], ['b', 2], ['c', 3], ['d', 4], ['e', 5]]) await touch(tasks[key], minute);
      await db.task.create({ data: { ownerId: OTHER_OWNER, title: 'Alpha of someone else', position: 1000 } });
      return { project, tasks };
    }

    it('lists non-archived tasks of the actor, most recently updated first (G-03, G-06)', async () => {
      await seedList();
      const body = await list();
      expect(body.data.map((task) => task.title)).toEqual(['Delta', 'Gamma login', 'Beta', 'Alpha']);
      expect(body.meta).toEqual({ page: 1, pageSize: 20, totalItems: 4, totalPages: 1 });
    });

    it('filters by project, and projectId=null selects global tasks (G-09)', async () => {
      const { project } = await seedList();
      expect(await titles(`?projectId=${project.id}`)).toEqual(['Gamma login', 'Alpha']);
      expect(await titles('?projectId=null')).toEqual(['Delta', 'Beta']);
    });

    it("lists the tasks of an archived project, and answers 404 PROJECT_NOT_FOUND for one that isn't the actor's", async () => {
      const { project } = await seedList();
      await db.project.update({ where: { id: project.id }, data: { status: 'archived', archivedAt: new Date() } });
      expect(await titles(`?projectId=${project.id}`)).toEqual(['Gamma login', 'Alpha']);

      const foreign = await db.project.create({ data: { ownerId: OTHER_OWNER, name: 'Theirs' } });
      for (const projectId of [UNKNOWN_ID, 'not-a-uuid', foreign.id]) {
        expectError(await call('GET', `/tasks?projectId=${projectId}`), 404, 'PROJECT_NOT_FOUND');
      }
    });

    it('filters by status and priority, combined with AND', async () => {
      await seedList();
      expect(await titles('?status=in_progress')).toEqual(['Gamma login']);
      expect(await titles('?priority=urgent')).toEqual(['Beta']);
      expect(await titles('?status=todo&priority=high')).toEqual([]);
    });

    it('combines every filter with a project scope, the sort and the page', async () => {
      const { project } = await seedList();
      await createTask({ title: 'Alpha login', projectId: project.id, priority: 'low', dueDate: '2026-12-12' });
      await createTask({ title: 'Alpha login later', projectId: project.id, priority: 'low', dueDate: '2026-12-30' });
      await createTask({ title: 'Alpha login global', priority: 'low', dueDate: '2026-12-12' });

      const scope = `?projectId=${project.id}&status=todo&priority=low&q=alpha&dueAfter=2026-12-01&dueBefore=2026-12-20`;
      expect(await titles(`${scope}&sortBy=dueDate&sortOrder=desc`)).toEqual(['Alpha login', 'Alpha']);
      const second = await list(`${scope}&sortBy=dueDate&sortOrder=asc&page=2&pageSize=1`);
      expect(second.data.map((task) => task.title)).toEqual(['Alpha login']);
      expect(second.meta).toEqual({ page: 2, pageSize: 1, totalItems: 2, totalPages: 2 });
    });

    it('combines projectId=null with the other filters (G-09)', async () => {
      const { project } = await seedList();
      await createTask({ title: 'Login in project', projectId: project.id, priority: 'urgent' });
      const done = await createTask({ title: 'Login done', priority: 'urgent' });
      await call('PATCH', `/tasks/${done.id}/status`, { status: 'done' });

      expect(await titles('?projectId=null&q=login&priority=urgent')).toEqual(['Login done', 'Beta']);
      expect(await titles('?projectId=null&q=login&priority=urgent&status=todo')).toEqual(['Beta']);
      expect(await titles('?projectId=null&status=in_progress')).toEqual([]);
    });

    it('matches q against title or description, case-insensitively, after trimming', async () => {
      await seedList();
      expect(await titles('?q=%20Login%20')).toEqual(['Gamma login', 'Beta']);
      expect(await titles('?q=%20%20')).toHaveLength(4);
    });

    it('filters by due date with inclusive bounds (G-10); tasks without one never match', async () => {
      await seedList();
      expect(await titles('?dueAfter=2026-12-15')).toEqual(['Delta', 'Beta']);
      expect(await titles('?dueBefore=2026-12-15')).toEqual(['Delta', 'Alpha']);
      expect(await titles('?dueAfter=2026-12-11&dueBefore=2026-12-19')).toEqual(['Delta']);
    });

    it('sorts by due date with tasks without one last, in both orders', async () => {
      await seedList();
      expect(await titles('?sortBy=dueDate&sortOrder=asc')).toEqual(['Alpha', 'Delta', 'Beta', 'Gamma login']);
      expect(await titles('?sortBy=dueDate&sortOrder=desc')).toEqual(['Beta', 'Delta', 'Alpha', 'Gamma login']);
    });

    it('sorts by priority rank, not alphabetically', async () => {
      await seedList();
      expect(await titles('?sortBy=priority&sortOrder=asc')).toEqual(['Alpha', 'Delta', 'Gamma login', 'Beta']);
      expect(await titles('?sortBy=priority')).toEqual(['Beta', 'Gamma login', 'Delta', 'Alpha']);
    });

    it('sorts by position and createdAt', async () => {
      const { project } = await seedList();
      expect(await titles(`?projectId=${project.id}&sortBy=position&sortOrder=asc`)).toEqual(['Alpha', 'Gamma login']);
      expect(await titles('?sortBy=createdAt&sortOrder=asc')).toEqual(['Alpha', 'Beta', 'Gamma login', 'Delta']);
    });

    it('pages through a priority sort across groups without overlaps or gaps', async () => {
      const priorities = ['urgent', 'low', 'high', 'urgent', 'medium', 'low', 'high', 'medium', 'urgent'];
      for (const [index, priority] of priorities.entries()) await createTask({ title: `T${index}`, priority });

      const seen = [];
      for (const page of [1, 2, 3, 4]) {
        const body = await list(`?sortBy=priority&page=${page}&pageSize=2`);
        expect(body.meta).toEqual({ page, pageSize: 2, totalItems: 9, totalPages: 5 });
        seen.push(...body.data);
      }
      seen.push(...(await list('?sortBy=priority&page=5&pageSize=2')).data);
      expect(seen.map((task) => task.priority)).toEqual([
        'urgent', 'urgent', 'urgent', 'high', 'high', 'medium', 'medium', 'low', 'low',
      ]);
      expect(new Set(seen.map((task) => task.id)).size).toBe(9);
      expect((await list('?sortBy=priority&page=6&pageSize=2')).data).toEqual([]);
    });

    it('pages through equal sort values without overlaps or gaps', async () => {
      const ids = [];
      for (let index = 0; index < 5; index += 1) ids.push((await createTask({ title: `Tie ${index}` })).id);
      await db.task.updateMany({ where: { id: { in: ids } }, data: { updatedAt: new Date('2026-12-01T10:00:00.000Z') } });

      const seen = [];
      for (const page of [1, 2, 3]) {
        const body = await list(`?page=${page}&pageSize=2`);
        expect(body.meta).toEqual({ page, pageSize: 2, totalItems: 5, totalPages: 3 });
        seen.push(...body.data.map((task) => task.id));
      }
      expect(seen).toEqual(ids.toSorted().toReversed());
    });

    it.each([
      '?status=archived',
      '?priority=critical',
      '?sortBy=title',
      '?sortOrder=up',
      '?dueBefore=2026-02-30',
      '?pageSize=101',
      '?archived=true',
    ])('rejects %s with 400 VALIDATION_ERROR', async (query) => {
      expectError(await call('GET', `/tasks${query}`), 400, 'VALIDATION_ERROR');
    });
  });

  describe('PATCH /tasks/:taskId', () => {
    it('updates only the given fields and returns the latest representation', async () => {
      const task = await createTask({ title: 'Before', description: 'Keep', labels: ['a'], dueDate: '2026-12-01' });
      const body = expectResponse(
        await call('PATCH', `/tasks/${task.id}`, { title: ' After ', labels: ['b', 'c'], dueDate: null, priority: 'high' }),
        200,
        taskResponseSchema,
      );
      expect(body.data).toMatchObject({
        title: 'After',
        description: 'Keep',
        labels: ['b', 'c'],
        dueDate: null,
        priority: 'high',
        status: 'todo',
        position: 1000,
        createdAt: task.createdAt,
      });
      expect(Date.parse(body.data.updatedAt)).toBeGreaterThanOrEqual(Date.parse(task.updatedAt));
    });

    it('moves a task to another scope and appends it there', async () => {
      const project = await createProject();
      await createTask({ title: 'Existing', projectId: project.id });
      const task = await createTask({ title: 'Global' });
      const moved = expectResponse(await call('PATCH', `/tasks/${task.id}`, { projectId: project.id }), 200, taskResponseSchema).data;
      expect(moved).toMatchObject({ projectId: project.id, position: 2000 });

      const back = expectResponse(await call('PATCH', `/tasks/${task.id}`, { projectId: null }), 200, taskResponseSchema).data;
      expect(back).toMatchObject({ projectId: null, position: 1000 });
    });

    it('keeps the position when projectId is unchanged, even if that project is archived since', async () => {
      const project = await createProject();
      await createTask({ title: 'First', projectId: project.id });
      const task = await createTask({ title: 'Second', projectId: project.id });
      await db.project.update({ where: { id: project.id }, data: { status: 'archived', archivedAt: new Date() } });
      const body = expectResponse(
        await call('PATCH', `/tasks/${task.id}`, { projectId: project.id, title: 'Renamed' }),
        200,
        taskResponseSchema,
      );
      expect(body.data).toMatchObject({ projectId: project.id, title: 'Renamed', position: 2000 });
    });

    it('answers 404 PROJECT_NOT_FOUND or 422 PROJECT_ARCHIVED for a new project reference', async () => {
      const task = await createTask({ title: 'T' });
      const archived = await archivedProject();
      expectError(await call('PATCH', `/tasks/${task.id}`, { projectId: UNKNOWN_ID }), 404, 'PROJECT_NOT_FOUND');
      expectError(await call('PATCH', `/tasks/${task.id}`, { projectId: 'x' }), 404, 'PROJECT_NOT_FOUND');
      expectError(await call('PATCH', `/tasks/${task.id}`, { projectId: archived.id, title: 'No' }), 422, 'PROJECT_ARCHIVED');
      expect(await db.task.findUnique({ where: { id: task.id } })).toMatchObject({ projectId: null, title: 'T' });
    });

    it.each([
      ['an empty body', {}],
      ['a status change', { status: 'done' }],
      ['a position', { position: 1 }],
      ['a timestamp', { archivedAt: null }],
      ['a null title', { title: null }],
    ])('rejects %s with 400 VALIDATION_ERROR', async (_case, payload) => {
      const task = await createTask({ title: 'T' });
      expectError(await call('PATCH', `/tasks/${task.id}`, payload), 400, 'VALIDATION_ERROR');
    });

    it('answers 409 ALREADY_ARCHIVED for an archived task (G-07) and changes nothing', async () => {
      const task = await createTask({ title: 'T' });
      await call('POST', `/tasks/${task.id}/archive`);
      expectError(await call('PATCH', `/tasks/${task.id}`, { title: 'Changed' }), 409, 'ALREADY_ARCHIVED');
      expect((await db.task.findUnique({ where: { id: task.id } })).title).toBe('T');
    });

    it('answers 404 for an unknown or malformed ID', async () => {
      expectError(await call('PATCH', `/tasks/${UNKNOWN_ID}`, { title: 'X' }), 404, 'RESOURCE_NOT_FOUND');
      expectError(await call('PATCH', '/tasks/nope', { title: 'X' }), 404, 'RESOURCE_NOT_FOUND');
    });
  });

  describe('PATCH /tasks/:taskId/status', () => {
    it('allows every transition, back and forth, and moves updatedAt', async () => {
      const task = await createTask({ title: 'Flow' });
      await db.task.update({ where: { id: task.id }, data: { updatedAt: new Date('2026-12-01T10:00:00.000Z') } });
      let previous = '2026-12-01T10:00:00.000Z';
      for (const status of ['done', 'todo', 'cancelled', 'in_review', 'in_progress', 'in_progress']) {
        const body = expectResponse(await call('PATCH', `/tasks/${task.id}/status`, { status }), 200, taskResponseSchema);
        expect(body.data.status).toBe(status);
        expect(Date.parse(body.data.updatedAt)).toBeGreaterThan(Date.parse(previous));
        previous = body.data.updatedAt;
      }
    });

    it.each([
      ['an unknown status', { status: 'blocked' }],
      ['an empty body', {}],
      ['another field', { status: 'done', title: 'X' }],
    ])('rejects %s with 400 VALIDATION_ERROR', async (_case, payload) => {
      const task = await createTask({ title: 'T' });
      expectError(await call('PATCH', `/tasks/${task.id}/status`, payload), 400, 'VALIDATION_ERROR');
    });

    it('changes the status of a task whose project is archived since (contract §7.2)', async () => {
      const project = await createProject();
      const task = await createTask({ title: 'T', projectId: project.id });
      await db.project.update({ where: { id: project.id }, data: { status: 'archived', archivedAt: new Date() } });
      const body = expectResponse(await call('PATCH', `/tasks/${task.id}/status`, { status: 'done' }), 200, taskResponseSchema);
      expect(body.data).toMatchObject({ projectId: project.id, status: 'done', position: task.position });
    });

    it('answers 409 ALREADY_ARCHIVED for an archived task (G-07)', async () => {
      const task = await createTask({ title: 'T' });
      await call('POST', `/tasks/${task.id}/archive`);
      expectError(await call('PATCH', `/tasks/${task.id}/status`, { status: 'done' }), 409, 'ALREADY_ARCHIVED');
      expect((await db.task.findUnique({ where: { id: task.id } })).status).toBe('todo');
    });

    it('answers 404 for an unknown or malformed ID', async () => {
      expectError(await call('PATCH', `/tasks/${UNKNOWN_ID}/status`, { status: 'done' }), 404, 'RESOURCE_NOT_FOUND');
      expectError(await call('PATCH', '/tasks/nope/status', { status: 'done' }), 404, 'RESOURCE_NOT_FOUND');
    });
  });

  describe('POST /tasks/:taskId/archive', () => {
    it('archives, then refuses to archive again without touching timestamps', async () => {
      const task = await createTask({ title: 'Lifecycle' });
      const archived = expectResponse(await call('POST', `/tasks/${task.id}/archive`), 200, taskResponseSchema).data;
      expect(archived).toMatchObject({ status: 'todo', archivedAt: expect.any(String) });

      expectError(await call('POST', `/tasks/${task.id}/archive`), 409, 'ALREADY_ARCHIVED');
      const stored = await db.task.findUnique({ where: { id: task.id } });
      expect(stored.archivedAt.toISOString()).toBe(archived.archivedAt);
      expect(stored.updatedAt.toISOString()).toBe(archived.updatedAt);
    });

    it('archives a task of an archived project', async () => {
      const project = await createProject();
      const task = await createTask({ title: 'T', projectId: project.id });
      await db.project.update({ where: { id: project.id }, data: { status: 'archived', archivedAt: new Date() } });
      expectResponse(await call('POST', `/tasks/${task.id}/archive`), 200, taskResponseSchema);
    });

    it('answers 404 for an unknown or malformed ID', async () => {
      expectError(await call('POST', `/tasks/${UNKNOWN_ID}/archive`), 404, 'RESOURCE_NOT_FOUND');
      expectError(await call('POST', '/tasks/x/archive'), 404, 'RESOURCE_NOT_FOUND');
    });
  });

  // With executions of the task: executions.test.js.
  describe('DELETE /tasks/:taskId', () => {
    it('deletes the task for good, without a body, and no other task', async () => {
      const task = await createTask({ title: 'Gone' });
      const other = await createTask({ title: 'Stays' });
      const response = await call('DELETE', `/tasks/${task.id}`);
      expect(response.statusCode, response.body).toBe(204);
      expect(response.body).toBe('');

      expect(await db.task.findMany({ where: { ownerId: OWNER }, select: { id: true } })).toEqual([{ id: other.id }]);
      expectError(await call('GET', `/tasks/${task.id}`), 404, 'RESOURCE_NOT_FOUND');
      expectError(await call('DELETE', `/tasks/${task.id}`), 404, 'RESOURCE_NOT_FOUND');
    });

    it('deletes an archived task, also in an archived project', async () => {
      const project = await archivedProject();
      const task = await db.task.create({
        data: { ownerId: OWNER, projectId: project.id, title: 'Old', position: 1000, archivedAt: new Date() },
      });
      expect((await call('DELETE', `/tasks/${task.id}`)).statusCode).toBe(204);
      expect(await db.task.count({ where: { ownerId: OWNER } })).toBe(0);
    });

    it('answers 404 for an unknown or malformed ID', async () => {
      expectError(await call('DELETE', `/tasks/${UNKNOWN_ID}`), 404, 'RESOURCE_NOT_FOUND');
      expectError(await call('DELETE', '/tasks/x'), 404, 'RESOURCE_NOT_FOUND');
    });
  });

  it('requires an authenticated actor', async () => {
    const anonymous = await createTestApp({ authAdapter: { authenticate: async () => null } });
    try {
      for (const [method, url, payload] of [
        ['GET', '/tasks'],
        ['POST', '/tasks', { title: 'X' }],
        ['GET', `/tasks/${UNKNOWN_ID}`],
        ['PATCH', `/tasks/${UNKNOWN_ID}`, { title: 'X' }],
        ['PATCH', `/tasks/${UNKNOWN_ID}/status`, { status: 'done' }],
        ['POST', `/tasks/${UNKNOWN_ID}/archive`],
        ['DELETE', `/tasks/${UNKNOWN_ID}`],
      ]) {
        const response = await anonymous.inject({ method, url: `/api/v1${url}`, ...(payload ? { payload } : {}) });
        expectError(response, 401, 'UNAUTHORIZED');
      }
    } finally {
      await anonymous.close();
    }
  });
});
