// Unit tests of the Tasks service (architecture §6.2) with an in-memory
// repository: reference and lifecycle rules, error codes, positions and DTO
// mapping, no database.
import { TASK_STATUSES } from '@devpilot/contracts';
import { describe, expect, it, vi } from 'vitest';

import { ApiError } from '../src/common/errors/api-error.js';
import { createTaskService } from '../src/modules/tasks/task.service.js';

const ACTOR = { id: '00000000-0000-4000-8000-0000000000a1' };
const TASK_ID = '00000000-0000-4000-8000-0000000000c1';
const ACTIVE_PROJECT = '00000000-0000-4000-8000-0000000000b1';
const ARCHIVED_PROJECT = '00000000-0000-4000-8000-0000000000b2';
const NOW = new Date('2026-12-16T12:00:00.000Z');

function record(overrides = {}) {
  return {
    id: TASK_ID,
    ownerId: ACTOR.id,
    projectId: null,
    title: 'Task',
    description: null,
    status: 'todo',
    priority: 'medium',
    dueDate: null,
    labels: [],
    position: 1000,
    createdAt: new Date('2026-12-01T10:00:00.000Z'),
    updatedAt: new Date('2026-12-02T10:00:00.000Z'),
    archivedAt: null,
    ...overrides,
  };
}

/** A repository over one stored task (or none) and two projects of the actor. */
function fakeRepository(stored = record(), { unfinished = false } = {}) {
  let current = stored;
  const projects = new Map([
    [ACTIVE_PROJECT, { status: 'active' }],
    [ARCHIVED_PROJECT, { status: 'archived' }],
  ]);
  const owns = (ownerId, id) => current && current.ownerId === ownerId && current.id === id;
  const tx = {
    lockProject: vi.fn(async (ownerId, id) => (ownerId === ACTOR.id ? (projects.get(id) ?? null) : null)),
    lockTask: vi.fn(async (ownerId, id) => (owns(ownerId, id) ? current : null)),
    nextPosition: vi.fn(async () => 5000),
    create: vi.fn(async (ownerId, data) => record({ ...data, ownerId })),
    update: vi.fn(async (_id, data) => {
      current = { ...current, ...data, updatedAt: NOW };
      return current;
    }),
    hasUnfinishedExecution: vi.fn(async () => unfinished),
    delete: vi.fn(async () => {
      current = null;
    }),
  };
  return {
    tx,
    list: vi.fn(async () => ({ items: current ? [current] : [], totalItems: current ? 1 : 0 })),
    findById: vi.fn(async (ownerId, id) => (owns(ownerId, id) ? current : null)),
    projectExists: vi.fn(async (ownerId, id) => ownerId === ACTOR.id && projects.has(id)),
    transaction: vi.fn((work) => work(tx)),
    updateWhereActive: vi.fn(async (ownerId, id, data) => {
      if (!owns(ownerId, id) || current.archivedAt) return null;
      current = { ...current, ...data, updatedAt: NOW };
      return current;
    }),
  };
}

function setup(stored, options) {
  const repository = fakeRepository(stored, options);
  return { repository, service: createTaskService({ repository, now: () => NOW }) };
}

async function expectApiError(promise, code) {
  const error = await promise.then(
    () => expect.unreachable('expected an ApiError'),
    (caught) => caught,
  );
  expect(error).toBeInstanceOf(ApiError);
  expect(error.code).toBe(code);
}

const createInput = (overrides = {}) => ({
  projectId: null,
  title: 'New',
  description: null,
  priority: 'medium',
  dueDate: null,
  labels: [],
  ...overrides,
});

describe('Tasks service', () => {
  it('maps records to DTOs without the owner, with a date-only dueDate', async () => {
    const { service } = setup(record({ dueDate: new Date('2026-12-31T00:00:00.000Z'), labels: ['a'] }));
    const task = await service.getTaskById(ACTOR, TASK_ID);
    expect(task).not.toHaveProperty('ownerId');
    expect(task).toMatchObject({ dueDate: '2026-12-31', labels: ['a'], createdAt: '2026-12-01T10:00:00.000Z' });
  });

  it('keeps the calendar date in a time zone behind UTC', async () => {
    const zone = process.env.TZ;
    process.env.TZ = 'America/Los_Angeles';
    try {
      const { service } = setup(record({ dueDate: new Date('2026-12-31T00:00:00.000Z') }));
      expect((await service.getTaskById(ACTOR, TASK_ID)).dueDate).toBe('2026-12-31');
    } finally {
      if (zone === undefined) delete process.env.TZ;
      else process.env.TZ = zone;
    }
  });

  describe('createTask', () => {
    it('appends the task to its scope and stores the due date as UTC midnight', async () => {
      const { service, repository } = setup(null);
      const task = await service.createTask(ACTOR, createInput({ projectId: ACTIVE_PROJECT, dueDate: '2026-12-31' }));
      expect(repository.tx.lockProject).toHaveBeenCalledWith(ACTOR.id, ACTIVE_PROJECT);
      expect(repository.tx.nextPosition).toHaveBeenCalledWith(ACTOR.id, ACTIVE_PROJECT);
      const [, data] = repository.tx.create.mock.calls[0];
      expect(data).toMatchObject({ position: 5000, dueDate: new Date('2026-12-31T00:00:00.000Z') });
      expect(task).toMatchObject({ position: 5000, dueDate: '2026-12-31' });
    });

    it('does not look up a project for a global task', async () => {
      const { service, repository } = setup(null);
      await service.createTask(ACTOR, createInput());
      expect(repository.tx.lockProject).not.toHaveBeenCalled();
      expect(repository.tx.nextPosition).toHaveBeenCalledWith(ACTOR.id, null);
    });

    it.each([
      ['an unknown project', '00000000-0000-4000-8000-0000000000ff', 'PROJECT_NOT_FOUND'],
      ['a malformed project ID', 'nope', 'PROJECT_NOT_FOUND'],
      ['an archived project', ARCHIVED_PROJECT, 'PROJECT_ARCHIVED'],
    ])('rejects %s', async (_case, projectId, code) => {
      const { service, repository } = setup(null);
      await expectApiError(service.createTask(ACTOR, createInput({ projectId })), code);
      expect(repository.tx.create).not.toHaveBeenCalled();
    });
  });

  describe('updateTask', () => {
    it('leaves the position alone when the project does not change', async () => {
      const { service, repository } = setup(record({ projectId: ACTIVE_PROJECT }));
      const task = await service.updateTask(ACTOR, TASK_ID, { projectId: ACTIVE_PROJECT, title: 'Renamed' });
      expect(repository.tx.lockProject).not.toHaveBeenCalled();
      expect(repository.tx.nextPosition).not.toHaveBeenCalled();
      expect(task).toMatchObject({ title: 'Renamed', position: 1000 });
    });

    it('appends the task to its new scope', async () => {
      const { service, repository } = setup();
      const task = await service.updateTask(ACTOR, TASK_ID, { projectId: ACTIVE_PROJECT });
      expect(repository.tx.nextPosition).toHaveBeenCalledWith(ACTOR.id, ACTIVE_PROJECT);
      expect(task).toMatchObject({ projectId: ACTIVE_PROJECT, position: 5000 });
    });

    it('appends the task to the global tasks when its project is cleared', async () => {
      const { service, repository } = setup(record({ projectId: ACTIVE_PROJECT }));
      const task = await service.updateTask(ACTOR, TASK_ID, { projectId: null });
      expect(repository.tx.lockProject).not.toHaveBeenCalled();
      expect(repository.tx.nextPosition).toHaveBeenCalledWith(ACTOR.id, null);
      expect(task).toMatchObject({ projectId: null, position: 5000 });
    });

    it('keeps the position of a global task that stays global', async () => {
      const { service, repository } = setup();
      const task = await service.updateTask(ACTOR, TASK_ID, { projectId: null, priority: 'high' });
      expect(repository.tx.nextPosition).not.toHaveBeenCalled();
      expect(task).toMatchObject({ priority: 'high', position: 1000 });
    });

    it('clears the due date with null', async () => {
      const { service, repository } = setup(record({ dueDate: new Date('2026-12-31T00:00:00.000Z') }));
      expect((await service.updateTask(ACTOR, TASK_ID, { dueDate: null })).dueDate).toBeNull();
      expect(repository.tx.update).toHaveBeenCalledWith(TASK_ID, { dueDate: null });
    });

    it.each([
      ['an unknown task', TASK_ID, record({ ownerId: 'someone-else' }), 'RESOURCE_NOT_FOUND'],
      ['a malformed task ID', 'nope', record(), 'RESOURCE_NOT_FOUND'],
      ['an archived task', TASK_ID, record({ archivedAt: NOW }), 'ALREADY_ARCHIVED'],
    ])('rejects %s', async (_case, taskId, stored, code) => {
      const { service, repository } = setup(stored);
      await expectApiError(service.updateTask(ACTOR, taskId, { title: 'X' }), code);
      expect(repository.tx.update).not.toHaveBeenCalled();
    });

    it('rejects a move to an archived project', async () => {
      const { service, repository } = setup();
      await expectApiError(service.updateTask(ACTOR, TASK_ID, { projectId: ARCHIVED_PROJECT }), 'PROJECT_ARCHIVED');
      expect(repository.tx.update).not.toHaveBeenCalled();
    });
  });

  describe('status and archive', () => {
    const TRANSITIONS = TASK_STATUSES.flatMap((from) => TASK_STATUSES.map((to) => [from, to]));

    // Permissive policy (contract §8.2): every pair, the same status included.
    it.each(TRANSITIONS)('allows %s → %s and keeps the position', async (from, to) => {
      const { service, repository } = setup(record({ status: from, position: 3000 }));
      const task = await service.changeTaskStatus(ACTOR, TASK_ID, to);
      expect(repository.updateWhereActive).toHaveBeenCalledWith(ACTOR.id, TASK_ID, { status: to });
      expect(task).toMatchObject({ status: to, position: 3000, updatedAt: NOW.toISOString() });
    });

    it('allows a status change of a task whose project is archived', async () => {
      const { service, repository } = setup(record({ projectId: ARCHIVED_PROJECT }));
      expect((await service.changeTaskStatus(ACTOR, TASK_ID, 'done')).status).toBe('done');
      expect(repository.projectExists).not.toHaveBeenCalled();
      expect(repository.tx.lockProject).not.toHaveBeenCalled();
    });

    it('archives without changing the status or the position', async () => {
      const { service, repository } = setup(record({ status: 'in_review', position: 3000 }));
      const task = await service.archiveTask(ACTOR, TASK_ID);
      expect(repository.updateWhereActive).toHaveBeenCalledWith(ACTOR.id, TASK_ID, { archivedAt: NOW });
      expect(task).toMatchObject({ status: 'in_review', position: 3000 });
    });

    it('archives with the current time', async () => {
      const { service } = setup();
      expect((await service.archiveTask(ACTOR, TASK_ID)).archivedAt).toBe(NOW.toISOString());
    });

    it.each(['changeTaskStatus', 'archiveTask'])('%s: 409 for an archived task, 404 for an unknown one', async (op) => {
      await expectApiError(setup(record({ archivedAt: NOW })).service[op](ACTOR, TASK_ID, 'done'), 'ALREADY_ARCHIVED');
      await expectApiError(setup(null).service[op](ACTOR, TASK_ID, 'done'), 'RESOURCE_NOT_FOUND');
      await expectApiError(setup().service[op](ACTOR, 'nope', 'done'), 'RESOURCE_NOT_FOUND');
    });
  });

  describe('deleteTask', () => {
    it.each([['an active', null], ['an archived', NOW]])('deletes %s task', async (_case, archivedAt) => {
      const { service, repository } = setup(record({ archivedAt }));
      expect(await service.deleteTask(ACTOR, TASK_ID)).toBeUndefined();
      expect(repository.tx.delete).toHaveBeenCalledWith(TASK_ID);
      await expectApiError(service.deleteTask(ACTOR, TASK_ID), 'RESOURCE_NOT_FOUND');
    });

    it('refuses a task with an unfinished execution, and an unknown or malformed ID', async () => {
      const busy = setup(record(), { unfinished: true });
      await expectApiError(busy.service.deleteTask(ACTOR, TASK_ID), 'TASK_IN_USE');
      expect(busy.repository.tx.delete).not.toHaveBeenCalled();
      await expectApiError(setup(null).service.deleteTask(ACTOR, TASK_ID), 'RESOURCE_NOT_FOUND');
      await expectApiError(setup().service.deleteTask(ACTOR, 'nope'), 'RESOURCE_NOT_FOUND');
    });
  });

  describe('listTasks', () => {
    it('checks a projectId filter, but not null or an omitted one', async () => {
      const { service, repository } = setup();
      await service.listTasks(ACTOR, { projectId: ARCHIVED_PROJECT });
      await service.listTasks(ACTOR, { projectId: null });
      await service.listTasks(ACTOR, {});
      expect(repository.projectExists).toHaveBeenCalledTimes(1);
      await expectApiError(service.listTasks(ACTOR, { projectId: 'nope' }), 'PROJECT_NOT_FOUND');
      await expectApiError(
        service.listTasks(ACTOR, { projectId: '00000000-0000-4000-8000-0000000000ff' }),
        'PROJECT_NOT_FOUND',
      );
      expect(repository.list).toHaveBeenCalledTimes(3);
    });
  });
});
