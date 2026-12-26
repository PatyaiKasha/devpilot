import { describe, expect, it } from 'vitest';

import {
  createTaskInputSchema,
  listTasksQuerySchema,
  TASK_PRIORITIES,
  TASK_STATUSES,
  taskIdParamsSchema,
  taskListResponseSchema,
  taskResponseSchema,
  taskSchema,
  updateTaskInputSchema,
  updateTaskStatusInputSchema,
} from '../src/index.js';

const ok = (schema, value) => schema.safeParse(value).success;

/** The contract §7.2 example. */
const task = {
  id: 'tsk_01J',
  projectId: 'prj_01J',
  title: 'Define API contracts',
  description: 'Document request and response schemas.',
  status: 'in_progress',
  priority: 'high',
  dueDate: '2026-12-20',
  labels: ['backend', 'architecture'],
  jiraUrl: null,
  position: 1000,
  createdAt: '2026-12-13T10:00:00.000Z',
  updatedAt: '2026-12-13T11:00:00.000Z',
  archivedAt: null,
};

describe('taskSchema (contract §7.2)', () => {
  it('accepts the contract example', () => {
    expect(taskSchema.parse(task)).toEqual(task);
  });

  it('accepts a global, archived task without a due date', () => {
    expect(
      ok(taskSchema, { ...task, projectId: null, dueDate: null, archivedAt: '2026-12-14T09:00:00.000Z' }),
    ).toBe(true);
  });

  it.each(TASK_STATUSES)('accepts status %s', (status) => {
    expect(ok(taskSchema, { ...task, status })).toBe(true);
  });

  it.each(TASK_PRIORITIES)('accepts priority %s', (priority) => {
    expect(ok(taskSchema, { ...task, priority })).toBe(true);
  });

  it.each(Object.keys(task))('requires %s', (key) => {
    const rest = Object.fromEntries(Object.entries(task).filter(([name]) => name !== key));
    expect(ok(taskSchema, rest)).toBe(false);
  });

  it.each(['projectId', 'description', 'dueDate', 'archivedAt'])('allows null %s', (key) => {
    expect(ok(taskSchema, { ...task, [key]: null })).toBe(true);
  });

  it.each(['id', 'title', 'status', 'priority', 'labels', 'position', 'createdAt', 'updatedAt'])(
    'rejects null %s',
    (key) => {
      expect(ok(taskSchema, { ...task, [key]: null })).toBe(false);
    },
  );

  it.each([
    ['leaked ownerId', { ownerId: 'u1' }],
    ['unknown status', { status: 'archived' }],
    ['unknown priority', { priority: 'critical' }],
    ['a timestamp as dueDate', { dueDate: '2026-12-20T00:00:00.000Z' }],
    ['an impossible dueDate', { dueDate: '2026-02-30' }],
    ['a string position', { position: '1000' }],
    ['offset datetime', { updatedAt: '2026-12-13T11:00:00+02:00' }],
    ['title over 200', { title: 'a'.repeat(201) }],
    ['description over 10,000', { description: 'a'.repeat(10001) }],
  ])('rejects %s', (_, change) => {
    expect(ok(taskSchema, { ...task, ...change })).toBe(false);
  });

  it('wraps in the success and list envelopes', () => {
    expect(ok(taskResponseSchema, { data: task })).toBe(true);
    expect(ok(taskResponseSchema, task)).toBe(false);
    const meta = { page: 1, pageSize: 20, totalItems: 1, totalPages: 1 };
    expect(ok(taskListResponseSchema, { data: [task], meta })).toBe(true);
    expect(ok(taskListResponseSchema, { data: [task] })).toBe(false);
  });
});

describe('createTaskInputSchema', () => {
  it('requires only title and fills defaults: global, medium, no due date', () => {
    expect(createTaskInputSchema.parse({ title: 'Write tests' })).toEqual({
      projectId: null,
      title: 'Write tests',
      description: null,
      priority: 'medium',
      dueDate: null,
      labels: [],
      jiraUrl: null,
    });
  });

  it('accepts every editable field and trims text and labels', () => {
    expect(
      createTaskInputSchema.parse({
        projectId: 'prj_01J',
        title: '  Define API contracts ',
        description: ' Schemas. ',
        priority: 'urgent',
        dueDate: '2026-12-20',
        labels: [' backend ', 'api'],
      }),
    ).toEqual({
      projectId: 'prj_01J',
      title: 'Define API contracts',
      description: 'Schemas.',
      priority: 'urgent',
      dueDate: '2026-12-20',
      labels: ['backend', 'api'],
      jiraUrl: null,
    });
  });

  it('accepts an explicit null projectId (global task)', () => {
    expect(createTaskInputSchema.parse({ title: 'T', projectId: null }).projectId).toBeNull();
  });

  it('stores an empty or blank description as null (G-16)', () => {
    expect(createTaskInputSchema.parse({ title: 'T', description: '' }).description).toBeNull();
    expect(createTaskInputSchema.parse({ title: 'T', description: '   ' }).description).toBeNull();
  });

  it('accepts lengths at the limits, counted after trimming', () => {
    expect(ok(createTaskInputSchema, { title: ` ${'a'.repeat(200)} `, description: 'a'.repeat(10000) })).toBe(true);
  });

  it.each([
    ['a missing title', { title: undefined }],
    ['an empty title', { title: '' }],
    ['a blank title', { title: '   ' }],
    ['a null title', { title: null }],
    ['a title over 200', { title: 'a'.repeat(201) }],
    ['a description over 10,000', { description: 'a'.repeat(10001) }],
    ['an empty projectId', { projectId: '' }],
    ['an unknown priority', { priority: 'critical' }],
    ['a null priority', { priority: null }],
    ['a timestamp as dueDate', { dueDate: '2026-12-20T10:00:00.000Z' }],
    ['an impossible dueDate', { dueDate: '2026-13-01' }],
    ['a non-padded dueDate', { dueDate: '2026-1-5' }],
    ['null labels', { labels: null }],
    ['duplicate labels (G-04)', { labels: ['api', ' api '] }],
    ['21 labels (G-04)', { labels: Array.from({ length: 21 }, (_, i) => `l${i}`) }],
    ['status (new tasks start as todo)', { status: 'done' }],
    ['position (server-managed, G-12)', { position: 1000 }],
    ['id', { id: 'tsk_1' }],
    ['archivedAt', { archivedAt: null }],
    ['an unknown field', { assignee: 'me' }],
  ])('rejects %s', (_, change) => {
    expect(ok(createTaskInputSchema, { title: 'T', ...change })).toBe(false);
  });
});

describe('updateTaskInputSchema', () => {
  it('accepts a single field and leaves the rest out', () => {
    expect(updateTaskInputSchema.parse({ priority: 'low' })).toEqual({ priority: 'low' });
  });

  it('accepts explicit null for nullable fields and replaces labels whole', () => {
    expect(
      updateTaskInputSchema.parse({ projectId: null, description: '', dueDate: null, labels: [] }),
    ).toEqual({ projectId: null, description: null, dueDate: null, labels: [] });
  });

  it.each([
    ['an empty body', {}],
    ['a null title', { title: null }],
    ['a blank title', { title: '  ' }],
    ['a null priority', { priority: null }],
    ['null labels', { labels: null }],
    ['status (status endpoint only)', { status: 'done' }],
    ['position', { position: 2000 }],
    ['archivedAt', { archivedAt: null }],
    ['updatedAt', { updatedAt: '2026-12-13T10:00:00.000Z' }],
    ['id', { id: 'tsk_1', title: 'T' }],
  ])('rejects %s', (_, body) => {
    expect(ok(updateTaskInputSchema, body)).toBe(false);
  });
});

describe('updateTaskStatusInputSchema (contract §8.2)', () => {
  it.each(TASK_STATUSES)('accepts %s', (status) => {
    expect(updateTaskStatusInputSchema.parse({ status })).toEqual({ status });
  });

  it.each([
    ['an empty body', {}],
    ['an unknown status', { status: 'archived' }],
    ['a null status', { status: null }],
    ['another field', { status: 'done', title: 'T' }],
  ])('rejects %s', (_, body) => {
    expect(ok(updateTaskStatusInputSchema, body)).toBe(false);
  });
});

describe('listTasksQuerySchema (contract §8.2)', () => {
  it('defaults: page 1, size 20, updatedAt desc (G-03), no filters', () => {
    expect(listTasksQuerySchema.parse({})).toEqual({
      page: 1,
      pageSize: 20,
      sortBy: 'updatedAt',
      sortOrder: 'desc',
    });
  });

  it('parses every documented parameter', () => {
    expect(
      listTasksQuerySchema.parse({
        page: '2',
        pageSize: '50',
        projectId: 'prj_01J',
        status: 'in_review',
        priority: 'high',
        q: '  contract ',
        dueBefore: '2026-12-31',
        dueAfter: '2026-12-01',
        sortBy: 'dueDate',
        sortOrder: 'asc',
      }),
    ).toEqual({
      page: 2,
      pageSize: 50,
      projectId: 'prj_01J',
      status: 'in_review',
      priority: 'high',
      q: 'contract',
      dueBefore: '2026-12-31',
      dueAfter: '2026-12-01',
      sortBy: 'dueDate',
      sortOrder: 'asc',
    });
  });

  it('reads the literal projectId=null as global tasks (G-09)', () => {
    expect(listTasksQuerySchema.parse({ projectId: 'null' }).projectId).toBeNull();
  });

  it('leaves projectId out when omitted: all projects and global tasks', () => {
    expect(listTasksQuerySchema.parse({})).not.toHaveProperty('projectId');
  });

  it.each(['createdAt', 'updatedAt', 'dueDate', 'priority', 'position'])('accepts sortBy=%s', (sortBy) => {
    expect(listTasksQuerySchema.parse({ sortBy }).sortBy).toBe(sortBy);
  });

  it('accepts the same day for both inclusive bounds (G-10)', () => {
    expect(ok(listTasksQuerySchema, { dueAfter: '2026-12-20', dueBefore: '2026-12-20' })).toBe(true);
  });

  it('treats an empty or blank q as not given', () => {
    expect(listTasksQuerySchema.parse({ q: '' }).q).toBeUndefined();
    expect(listTasksQuerySchema.parse({ q: '   ' }).q).toBeUndefined();
  });

  it.each([
    ['an empty projectId', { projectId: '' }],
    ['repeated projectId', { projectId: ['p1', 'p2'] }],
    ['an unknown status', { status: 'archived' }],
    ['status=all (archived tasks are never listed, G-06)', { status: 'all' }],
    ['repeated status', { status: ['todo', 'done'] }],
    ['an unknown priority', { priority: 'critical' }],
    ['a timestamp as dueBefore (G-10)', { dueBefore: '2026-12-31T00:00:00.000Z' }],
    ['an impossible dueAfter', { dueAfter: '2026-02-30' }],
    ['q over 200 (G-17)', { q: 'a'.repeat(201) }],
    ['sortBy outside the allow-list', { sortBy: 'title' }],
    ['sortBy status', { sortBy: 'status' }],
    ['a bad sortOrder', { sortOrder: 'up' }],
    ['a bad page', { page: '0' }],
    ['an unknown parameter', { archived: 'true' }],
  ])('rejects %s', (_, query) => {
    expect(ok(listTasksQuerySchema, query)).toBe(false);
  });
});

describe('taskIdParamsSchema', () => {
  it('accepts any non-empty opaque ID (ADR-001)', () => {
    expect(taskIdParamsSchema.parse({ taskId: 'not-a-uuid' })).toEqual({ taskId: 'not-a-uuid' });
  });

  it('rejects an empty ID and unknown params', () => {
    expect(ok(taskIdParamsSchema, { taskId: '' })).toBe(false);
    expect(ok(taskIdParamsSchema, { taskId: 't1', projectId: 'p1' })).toBe(false);
  });
});
