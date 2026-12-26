// GET /overview (contract §8.8, G-01, G-02, G-13) against the `_test`
// database, through the real app with an injected actor: metrics checked
// against persisted fixtures, archived and foreign records excluded.
import { errorResponseSchema, overviewResponseSchema, TASK_STATUSES } from '@devpilot/contracts';
import { createDbClient } from '@devpilot/database';
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';

import { createActor } from '../src/auth/actor.js';

import { createTestApp, TEST_DATABASE_URL } from './helpers.js';

// This file's own actors: no other test file sees their rows.
const OWNER = '0e1d0000-0000-4000-8000-000000000001';
const OTHER_OWNER = '0e1d0000-0000-4000-8000-000000000002';

const actorAdapter = (id) => ({ authenticate: async () => createActor(id) });

const DAY = 24 * 60 * 60 * 1000;
/** A `DATE` value `offset` days from today (UTC), as Prisma stores it. */
const dueIn = (offset) => new Date(Date.parse(`${new Date().toISOString().slice(0, 10)}T00:00:00.000Z`) + offset * DAY);
/** A distinct `updatedAt`: larger `minute` = more recent. */
const at = (minute) => new Date(Date.UTC(2026, 11, 10, 9, minute));

describe.skipIf(!TEST_DATABASE_URL)('Overview API', () => {
  const db = TEST_DATABASE_URL ? createDbClient({ connectionString: TEST_DATABASE_URL }) : undefined;
  let app;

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

  async function getOverview(query = '') {
    const response = await app.inject({ method: 'GET', url: `/api/v1/overview${query}` });
    expect(response.statusCode, response.body).toBe(200);
    const body = response.json();
    expect(overviewResponseSchema.safeParse(body).success, response.body).toBe(true);
    return body.data;
  }

  const project = (data = {}) => db.project.create({ data: { ownerId: OWNER, name: 'Project', ...data } });
  const archivedProject = (data = {}) =>
    project({ name: 'Archived', status: 'archived', archivedAt: new Date('2026-12-01T10:00:00.000Z'), ...data });
  const task = (data = {}) => db.task.create({ data: { ownerId: OWNER, title: 'Task', position: 1000, ...data } });
  const archivedTask = (data = {}) => task({ archivedAt: new Date('2026-12-01T10:00:00.000Z'), ...data });
  const countsOf = (overview) => Object.fromEntries(overview.tasksByStatus.map(({ status, count }) => [status, count]));

  it('returns a first-use overview: zero metrics, all five statuses, empty lists', async () => {
    expect(await getOverview()).toEqual({
      metrics: { activeProjectCount: 0, openTaskCount: 0, completedTaskCount: 0 },
      tasksByStatus: TASK_STATUSES.map((status) => ({ status, count: 0 })),
      recentProjects: [],
      recentTasks: [],
      myFocusTasks: [],
    });
  });

  it('computes the metrics from persisted records, without archived or foreign ones', async () => {
    const active = await project();
    await project({ name: 'Second' });
    const archived = await archivedProject();
    await project({ ownerId: OTHER_OWNER });

    const statuses = ['todo', 'todo', 'in_progress', 'in_review', 'done', 'done', 'done', 'cancelled'];
    for (const status of statuses) await task({ status, projectId: active.id });
    // Not archived itself: it still counts, as it is still listed by GET /tasks.
    await task({ status: 'in_progress', projectId: archived.id });
    await task({ status: 'todo' });
    await archivedTask({ status: 'todo' });
    await archivedTask({ status: 'done' });
    await task({ ownerId: OTHER_OWNER, status: 'done' });

    const overview = await getOverview();
    expect(overview.metrics).toEqual({ activeProjectCount: 2, openTaskCount: 6, completedTaskCount: 3 });
    expect(overview.tasksByStatus).toEqual([
      { status: 'todo', count: 3 },
      { status: 'in_progress', count: 2 },
      { status: 'in_review', count: 1 },
      { status: 'done', count: 3 },
      { status: 'cancelled', count: 1 },
    ]);
  });

  it('follows a status change: open and completed counts move', async () => {
    const created = await task({ status: 'in_progress' });
    const before = await getOverview();
    expect(before.metrics).toMatchObject({ openTaskCount: 1, completedTaskCount: 0 });

    const response = await app.inject({
      method: 'PATCH',
      url: `/api/v1/tasks/${created.id}/status`,
      payload: { status: 'done' },
    });
    expect(response.statusCode, response.body).toBe(200);

    const after = await getOverview();
    expect(after.metrics).toMatchObject({ openTaskCount: 0, completedTaskCount: 1 });
    expect(countsOf(after)).toMatchObject({ in_progress: 0, done: 1 });
  });

  async function send(method, url, payload) {
    const response = await app.inject({ method, url: `/api/v1${url}`, ...(payload ? { payload } : {}) });
    expect(response.statusCode, response.body).toBeLessThan(300);
    return response.json().data;
  }

  /** `meta.totalItems` of a list endpoint: what the Overview links open (MVP plan Epic 5). */
  async function totalOf(url) {
    const response = await app.inject({ method: 'GET', url: `/api/v1${url}` });
    expect(response.statusCode, response.body).toBe(200);
    return response.json().meta.totalItems;
  }

  /** Every count equals the total of the list it links to: Projects (active) and Tasks by status. */
  async function expectCountsMatchLists() {
    const overview = await getOverview();
    expect(overview.metrics.activeProjectCount).toBe(await totalOf('/projects'));
    expect(overview.metrics.completedTaskCount).toBe(await totalOf('/tasks?status=done'));
    let open = 0;
    for (const { status, count } of overview.tasksByStatus) {
      expect(count, status).toBe(await totalOf(`/tasks?status=${status}`));
      if (status !== 'done' && status !== 'cancelled') open += count;
    }
    expect(overview.metrics.openTaskCount).toBe(open);
    return overview;
  }

  it('leaves out a task deleted through the API: counts, recent and focus tasks', async () => {
    const deleted = await task({ status: 'in_progress', updatedAt: at(2) });
    const kept = await task({ status: 'todo', updatedAt: at(1) });
    const idsIn = ({ recentTasks, myFocusTasks }) => [recentTasks, myFocusTasks].map((list) => list.map(({ id }) => id));
    const before = await getOverview();
    expect(before.metrics.openTaskCount).toBe(2);
    expect(idsIn(before)).toEqual([[deleted.id, kept.id], [deleted.id, kept.id]]);

    const response = await app.inject({ method: 'DELETE', url: `/api/v1/tasks/${deleted.id}` });
    expect(response.statusCode, response.body).toBe(204);

    const after = await getOverview();
    expect(after.metrics.openTaskCount).toBe(1);
    expect(countsOf(after)).toMatchObject({ in_progress: 0, todo: 1 });
    expect(idsIn(after)).toEqual([[kept.id], [kept.id]]);
  });

  it('agrees with the filtered lists it links to, through API writes and archives', async () => {
    const alpha = await send('POST', '/projects', { name: 'Alpha' });
    const beta = await send('POST', '/projects', { name: 'Beta' });
    const tasks = [];
    for (const [title, projectId] of [['A1', alpha.id], ['A2', alpha.id], ['B1', beta.id], ['G1', null], ['G2', null]]) {
      tasks.push(await send('POST', '/tasks', { title, projectId }));
    }
    await send('PATCH', `/tasks/${tasks[1].id}/status`, { status: 'in_progress' });
    await send('PATCH', `/tasks/${tasks[2].id}/status`, { status: 'done' });
    await send('PATCH', `/tasks/${tasks[3].id}/status`, { status: 'cancelled' });

    let overview = await expectCountsMatchLists();
    expect(overview.metrics).toEqual({ activeProjectCount: 2, openTaskCount: 3, completedTaskCount: 1 });

    // Archiving a project drops it from the count; its tasks stay listed and counted (§8.1).
    await send('POST', `/projects/${beta.id}/archive`);
    overview = await expectCountsMatchLists();
    expect(overview.metrics).toEqual({ activeProjectCount: 1, openTaskCount: 3, completedTaskCount: 1 });
    expect(overview.recentProjects.map((item) => item.name)).toEqual(['Alpha']);

    // Archiving a task removes it from every count and list.
    await send('POST', `/tasks/${tasks[0].id}/archive`);
    overview = await expectCountsMatchLists();
    expect(overview.metrics).toEqual({ activeProjectCount: 1, openTaskCount: 2, completedTaskCount: 1 });
    expect(overview.recentTasks.map((item) => item.title)).not.toContain('A1');
    expect(overview.myFocusTasks.map((item) => item.title)).not.toContain('A1');

    // Restoring the project brings its count back.
    await send('POST', `/projects/${beta.id}/restore`);
    overview = await expectCountsMatchLists();
    expect(overview.metrics.activeProjectCount).toBe(2);
  });

  it('lists recent active projects and tasks by updatedAt descending, 5 by default (G-01)', async () => {
    for (let minute = 1; minute <= 7; minute += 1) {
      await project({ name: `P${minute}`, updatedAt: at(minute) });
      await task({ title: `T${minute}`, updatedAt: at(minute) });
    }
    await archivedProject({ name: 'Archived newest', updatedAt: at(50) });
    await archivedTask({ title: 'Archived newest', updatedAt: at(50) });
    await project({ ownerId: OTHER_OWNER, name: 'Foreign newest', updatedAt: at(50) });
    await task({ ownerId: OTHER_OWNER, title: 'Foreign newest', updatedAt: at(50) });

    const overview = await getOverview();
    expect(overview.recentProjects.map((item) => item.name)).toEqual(['P7', 'P6', 'P5', 'P4', 'P3']);
    expect(overview.recentTasks.map((item) => item.title)).toEqual(['T7', 'T6', 'T5', 'T4', 'T3']);
    expect(overview.recentProjects[0]).toMatchObject({ status: 'active', techStack: [], archivedAt: null });

    const limited = await getOverview('?recentProjectsLimit=2&recentTasksLimit=10');
    expect(limited.recentProjects.map((item) => item.name)).toEqual(['P7', 'P6']);
    expect(limited.recentTasks.map((item) => item.title)).toEqual(['T7', 'T6', 'T5', 'T4', 'T3', 'T2', 'T1']);
  });

  it('orders myFocusTasks by G-02: overdue, priority, due date, then updatedAt', async () => {
    await task({ title: 'overdue low', priority: 'low', dueDate: dueIn(-1) });
    await task({ title: 'overdue urgent', priority: 'urgent', dueDate: dueIn(-5) });
    await task({ title: 'urgent in 3 days', priority: 'urgent', dueDate: dueIn(3), status: 'in_review' });
    await task({ title: 'urgent no date', priority: 'urgent' });
    await task({ title: 'urgent tomorrow', priority: 'urgent', dueDate: dueIn(1), status: 'in_progress' });
    await task({ title: 'high older', priority: 'high', dueDate: dueIn(1), updatedAt: at(1) });
    await task({ title: 'high newer', priority: 'high', dueDate: dueIn(1), updatedAt: at(2) });
    await task({ title: 'medium no date', priority: 'medium' });
    await task({ title: 'low due today', priority: 'low', dueDate: dueIn(0) });
    // Not open work, archived, or someone else's: never in focus.
    await task({ title: 'done', priority: 'urgent', dueDate: dueIn(-9), status: 'done' });
    await task({ title: 'cancelled', priority: 'urgent', dueDate: dueIn(-9), status: 'cancelled' });
    await archivedTask({ title: 'archived', priority: 'urgent', dueDate: dueIn(-9) });
    await task({ ownerId: OTHER_OWNER, title: 'foreign', priority: 'urgent', dueDate: dueIn(-9) });

    const expected = [
      'overdue urgent',
      'overdue low',
      'urgent tomorrow',
      'urgent in 3 days',
      'urgent no date',
      'high newer',
      'high older',
      'medium no date',
      'low due today',
    ];
    const full = await getOverview('?recentTasksLimit=10');
    expect(full.myFocusTasks.map((item) => item.title)).toEqual(expected);

    const limited = await getOverview('?recentTasksLimit=3');
    expect(limited.myFocusTasks.map((item) => item.title)).toEqual(expected.slice(0, 3));
    expect(limited.recentTasks).toHaveLength(3);
  });

  it.each(['?recentTasksLimit=11', '?recentProjectsLimit=0', '?recentProjectsLimit=abc', '?limit=5'])(
    'rejects %s with 400 VALIDATION_ERROR',
    async (query) => {
      const response = await app.inject({ method: 'GET', url: `/api/v1/overview${query}` });
      expect(response.statusCode, response.body).toBe(400);
      const body = response.json();
      expect(errorResponseSchema.safeParse(body).success).toBe(true);
      expect(body.error.code).toBe('VALIDATION_ERROR');
    },
  );
});
