import { describe, expect, it } from 'vitest';

import {
  buildTasksByStatus,
  OVERVIEW_LIMITS,
  overviewQuerySchema,
  overviewResponseSchema,
  overviewSchema,
  TASK_STATUSES,
  tasksByStatusSchema,
} from '../src/index.js';

const ok = (schema, value) => schema.safeParse(value).success;

const project = {
  id: 'prj_01J',
  name: 'DevPilot',
  description: null,
  status: 'active',
  techStack: ['Next.js'],
  repositoryUrl: null,
  localPath: null,
  instructions: null,
  createdAt: '2026-12-13T10:00:00.000Z',
  updatedAt: '2026-12-13T11:00:00.000Z',
  archivedAt: null,
};

const task = {
  id: 'tsk_01J',
  projectId: 'prj_01J',
  title: 'Define API contracts',
  description: null,
  status: 'in_progress',
  priority: 'high',
  dueDate: '2026-12-20',
  labels: [],
  jiraUrl: null,
  position: 1000,
  createdAt: '2026-12-13T10:00:00.000Z',
  updatedAt: '2026-12-13T11:00:00.000Z',
  archivedAt: null,
};

/** The contract §8.8 example, with one item in each list. */
const overview = {
  metrics: { activeProjectCount: 3, openTaskCount: 12, completedTaskCount: 8 },
  tasksByStatus: [
    { status: 'todo', count: 4 },
    { status: 'in_progress', count: 5 },
    { status: 'in_review', count: 2 },
    { status: 'done', count: 8 },
    { status: 'cancelled', count: 1 },
  ],
  recentProjects: [project],
  recentTasks: [task],
  myFocusTasks: [task],
};

describe('overviewQuerySchema (contract §8.8)', () => {
  it('defaults both limits to 5', () => {
    expect(overviewQuerySchema.parse({})).toEqual({ recentProjectsLimit: 5, recentTasksLimit: 5 });
  });

  it('parses query strings', () => {
    expect(overviewQuerySchema.parse({ recentProjectsLimit: '1', recentTasksLimit: '10' })).toEqual({
      recentProjectsLimit: 1,
      recentTasksLimit: 10,
    });
  });

  it.each(['recentProjectsLimit', 'recentTasksLimit'])('rejects invalid %s values', (key) => {
    for (const value of ['0', '11', '-1', '1.5', '1e1', '', 'abc']) {
      expect(ok(overviewQuerySchema, { [key]: value }), `${key}=${value}`).toBe(false);
    }
  });

  it('rejects unknown query parameters', () => {
    expect(ok(overviewQuerySchema, { limit: '5' })).toBe(false);
    expect(ok(overviewQuerySchema, { page: '1' })).toBe(false);
  });
});

describe('tasksByStatus (G-13)', () => {
  it('builds every status in enum order with zero counts', () => {
    expect(buildTasksByStatus({ done: 2, todo: 1 })).toEqual([
      { status: 'todo', count: 1 },
      { status: 'in_progress', count: 0 },
      { status: 'in_review', count: 0 },
      { status: 'done', count: 2 },
      { status: 'cancelled', count: 0 },
    ]);
    expect(buildTasksByStatus().map((item) => item.status)).toEqual([...TASK_STATUSES]);
    expect(ok(tasksByStatusSchema, buildTasksByStatus())).toBe(true);
  });

  it.each([
    ['a missing status', overview.tasksByStatus.slice(0, 4)],
    ['a duplicated status', [...overview.tasksByStatus, { status: 'done', count: 0 }]],
    ['the wrong order', [...overview.tasksByStatus].reverse()],
    ['an empty list', []],
    ['an unknown status', [...overview.tasksByStatus.slice(0, 4), { status: 'archived', count: 0 }]],
    ['a negative count', buildTasksByStatus({ todo: -1 })],
    ['a fractional count', buildTasksByStatus({ todo: 1.5 })],
    ['an extra field', [{ status: 'todo', count: 0, label: 'To do' }, ...overview.tasksByStatus.slice(1)]],
  ])('rejects %s', (_, items) => {
    expect(ok(tasksByStatusSchema, items)).toBe(false);
  });
});

describe('overviewSchema (contract §8.8, G-01)', () => {
  it('accepts the contract example', () => {
    expect(overviewSchema.parse(overview)).toEqual(overview);
  });

  it('accepts a first-use overview: zero counts, empty lists', () => {
    expect(
      ok(overviewSchema, {
        metrics: { activeProjectCount: 0, openTaskCount: 0, completedTaskCount: 0 },
        tasksByStatus: buildTasksByStatus(),
        recentProjects: [],
        recentTasks: [],
        myFocusTasks: [],
      }),
    ).toBe(true);
  });

  it.each(Object.keys(overview))('requires %s', (key) => {
    const rest = Object.fromEntries(Object.entries(overview).filter(([name]) => name !== key));
    expect(ok(overviewSchema, rest)).toBe(false);
  });

  it.each(Object.keys(overview.metrics))('requires a non-negative integer metric %s', (key) => {
    const withMetric = (value) => ({ ...overview, metrics: { ...overview.metrics, [key]: value } });
    expect(ok(overviewSchema, withMetric(-1))).toBe(false);
    expect(ok(overviewSchema, withMetric(1.5))).toBe(false);
    expect(ok(overviewSchema, withMetric('3'))).toBe(false);
    expect(ok(overviewSchema, withMetric(null))).toBe(false);
  });

  it.each([
    ['AI session metrics', { metrics: { ...overview.metrics, aiSessionCount: 0 } }],
    ['token or cost fields', { tokenUsage: 0 }],
    ['agent activity', { agentActivity: [] }],
  ])('rejects %s (MVP boundary)', (_, change) => {
    expect(ok(overviewSchema, { ...overview, ...change })).toBe(false);
  });

  it('requires full Project DTOs in recentProjects', () => {
    expect(ok(overviewSchema, { ...overview, recentProjects: [{ id: project.id, name: project.name }] })).toBe(false);
    expect(ok(overviewSchema, { ...overview, recentProjects: [{ ...project, ownerId: 'u1' }] })).toBe(false);
    expect(ok(overviewSchema, { ...overview, recentProjects: [task] })).toBe(false);
  });

  it.each(['recentTasks', 'myFocusTasks'])('requires full Task DTOs in %s', (key) => {
    expect(ok(overviewSchema, { ...overview, [key]: [{ id: task.id, title: task.title }] })).toBe(false);
    expect(ok(overviewSchema, { ...overview, [key]: [{ ...task, ownerId: 'u1' }] })).toBe(false);
    expect(ok(overviewSchema, { ...overview, [key]: [project] })).toBe(false);
  });

  it.each([
    ['recentProjects', project],
    ['recentTasks', task],
    ['myFocusTasks', task],
  ])('caps %s at the maximum limit', (key, item) => {
    const list = (length) => Array.from({ length }, (_, index) => ({ ...item, id: `${item.id}_${index}` }));
    expect(ok(overviewSchema, { ...overview, [key]: list(OVERVIEW_LIMITS.MAX_RECENT_LIMIT) })).toBe(true);
    expect(ok(overviewSchema, { ...overview, [key]: list(OVERVIEW_LIMITS.MAX_RECENT_LIMIT + 1) })).toBe(false);
  });

  it('wraps in the success envelope', () => {
    expect(ok(overviewResponseSchema, { data: overview })).toBe(true);
    expect(ok(overviewResponseSchema, overview)).toBe(false);
    expect(ok(overviewResponseSchema, { data: overview, meta: {} })).toBe(false);
  });
});
