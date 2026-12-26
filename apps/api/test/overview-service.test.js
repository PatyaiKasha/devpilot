// Unit tests of the Overview service (architecture §6.7) with an in-memory
// repository: metric arithmetic, G-13 status counts, "today" in UTC and DTO
// mapping, no database. Ordering and archived filtering are SQL and are
// covered by overview.test.js against the database.
import { overviewSchema } from '@devpilot/contracts';
import { describe, expect, it, vi } from 'vitest';

import { createOverviewService } from '../src/modules/overview/overview.service.js';

const ACTOR = { id: '00000000-0000-4000-8000-0000000000a1' };

const projectRecord = {
  id: '00000000-0000-4000-8000-0000000000b1',
  ownerId: ACTOR.id,
  name: 'Project',
  description: null,
  status: 'active',
  techStack: ['Fastify'],
  repositoryUrl: null,
  localPath: null,
  instructions: null,
  createdAt: new Date('2026-12-01T10:00:00.000Z'),
  updatedAt: new Date('2026-12-02T10:00:00.000Z'),
  archivedAt: null,
};

const taskRecord = {
  id: '00000000-0000-4000-8000-0000000000c1',
  ownerId: ACTOR.id,
  projectId: projectRecord.id,
  title: 'Task',
  description: null,
  status: 'todo',
  priority: 'high',
  dueDate: new Date('2026-12-20T00:00:00.000Z'),
  labels: [],
  jiraUrl: null,
  position: 1000,
  createdAt: new Date('2026-12-01T10:00:00.000Z'),
  updatedAt: new Date('2026-12-02T10:00:00.000Z'),
  archivedAt: null,
};

function serviceWith(snapshot, now = () => new Date('2026-12-16T23:30:00.000-02:00')) {
  const repository = {
    snapshot: vi.fn(async () => ({
      activeProjectCount: 0,
      taskCountsByStatus: {},
      recentProjects: [],
      recentTasks: [],
      focusTasks: [],
      ...snapshot,
    })),
  };
  return { repository, service: createOverviewService({ repository, now }) };
}

const QUERY = { recentProjectsLimit: 3, recentTasksLimit: 7 };

describe('Overview service', () => {
  it('passes the actor, the limits and the UTC date to the repository', async () => {
    const { repository, service } = serviceWith();
    await service.getOverview(ACTOR, QUERY);
    // 23:30 at UTC-2 is already the next day in UTC.
    expect(repository.snapshot).toHaveBeenCalledWith(ACTOR.id, { ...QUERY, today: '2026-12-17' });
  });

  it('returns a first-use overview: zero counts for every status, empty lists', async () => {
    const { service } = serviceWith();
    const overview = await service.getOverview(ACTOR, QUERY);
    expect(overview).toEqual({
      metrics: { activeProjectCount: 0, openTaskCount: 0, completedTaskCount: 0 },
      tasksByStatus: [
        { status: 'todo', count: 0 },
        { status: 'in_progress', count: 0 },
        { status: 'in_review', count: 0 },
        { status: 'done', count: 0 },
        { status: 'cancelled', count: 0 },
      ],
      recentProjects: [],
      recentTasks: [],
      myFocusTasks: [],
    });
    expect(overviewSchema.safeParse(overview).success).toBe(true);
  });

  it('counts todo, in_progress and in_review as open, done as completed, cancelled as neither', async () => {
    const { service } = serviceWith({
      activeProjectCount: 2,
      taskCountsByStatus: { cancelled: 7, done: 5, in_review: 3, todo: 1, in_progress: 2 },
    });
    const { metrics, tasksByStatus } = await service.getOverview(ACTOR, QUERY);
    expect(metrics).toEqual({ activeProjectCount: 2, openTaskCount: 6, completedTaskCount: 5 });
    expect(tasksByStatus).toEqual([
      { status: 'todo', count: 1 },
      { status: 'in_progress', count: 2 },
      { status: 'in_review', count: 3 },
      { status: 'done', count: 5 },
      { status: 'cancelled', count: 7 },
    ]);
  });

  it('maps records to DTOs in the order the repository returns them', async () => {
    const second = { ...taskRecord, id: '00000000-0000-4000-8000-0000000000c2', dueDate: null };
    const { service } = serviceWith({
      recentProjects: [projectRecord],
      recentTasks: [second, taskRecord],
      focusTasks: [taskRecord, second],
    });
    const overview = await service.getOverview(ACTOR, QUERY);
    expect(overviewSchema.safeParse(overview).success).toBe(true);
    expect(overview.recentProjects).toEqual([expect.objectContaining({ id: projectRecord.id, name: 'Project' })]);
    expect(overview.recentProjects[0]).not.toHaveProperty('ownerId');
    expect(overview.recentTasks.map((task) => task.id)).toEqual([second.id, taskRecord.id]);
    expect(overview.myFocusTasks.map((task) => task.id)).toEqual([taskRecord.id, second.id]);
    expect(overview.myFocusTasks[0]).toMatchObject({ dueDate: '2026-12-20', updatedAt: '2026-12-02T10:00:00.000Z' });
    expect(overview.myFocusTasks[0]).not.toHaveProperty('ownerId');
  });
});
