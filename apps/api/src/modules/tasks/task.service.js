import { isUuid } from '../../common/ids.js';

import { projectArchived, projectNotFound, taskAlreadyArchived, taskInUse, taskNotFound } from './task.errors.js';
import { toTaskData, toTaskDto } from './task.mapper.js';

/**
 * Task use cases (architecture §6.2). Inputs are already parsed by the
 * contract schemas (trimmed, defaults applied); the service enforces the
 * reference and lifecycle rules and returns DTOs.
 *
 * - A referenced project must be the actor's (`404 PROJECT_NOT_FOUND`, also
 *   for a malformed ID) and active (`422 PROJECT_ARCHIVED`).
 * - `position` is server-managed: a new task, or one moved to another
 *   project (or to the global tasks), is appended to its scope (G-12).
 * - Status transitions are permissive between all statuses (contract §8.2);
 *   `INVALID_STATUS_TRANSITION` stays reserved for stricter rules.
 * - Archived tasks cannot be edited, re-archived or change status
 *   (`409 ALREADY_ARCHIVED`, G-07); those writes are conditional on
 *   `archivedAt IS NULL`, so a concurrent archive cannot be overwritten.
 * - Any task can be deleted, archived ones too, unless one of its executions
 *   is unfinished (`409 TASK_IN_USE`, D-025). Finished executions stay.
 *
 * @param {{ repository: ReturnType<typeof import('./task.repository.js').createTaskRepository>,
 *   now?: () => Date }} deps
 */
export function createTaskService({ repository, now = () => new Date() }) {
  /** The task, or 404 for a malformed, unknown or foreign ID. */
  async function findOrThrow(actor, taskId) {
    if (!isUuid(taskId)) throw taskNotFound();
    const task = await repository.findById(actor.id, taskId);
    if (!task) throw taskNotFound();
    return task;
  }

  /** Locks the referenced project for the transaction, or throws its reference error. */
  async function requireActiveProject(repo, actor, projectId) {
    if (!isUuid(projectId)) throw projectNotFound();
    const project = await repo.lockProject(actor.id, projectId);
    if (!project) throw projectNotFound();
    if (project.status !== 'active') throw projectArchived();
  }

  /** Runs a write that only applies while the task is not archived. */
  async function writeWhileActive(actor, taskId, data) {
    if (!isUuid(taskId)) throw taskNotFound();
    const updated = await repository.updateWhereActive(actor.id, taskId, data);
    if (updated) return toTaskDto(updated);
    await findOrThrow(actor, taskId);
    throw taskAlreadyArchived();
  }

  return {
    /** A `projectId` filter must name one of the actor's projects; archived ones are fine. */
    async listTasks(actor, query) {
      const { projectId } = query;
      if (typeof projectId === 'string') {
        if (!isUuid(projectId) || !(await repository.projectExists(actor.id, projectId))) {
          throw projectNotFound();
        }
      }
      const { items, totalItems } = await repository.list(actor.id, query);
      return { items: items.map(toTaskDto), totalItems };
    },

    createTask(actor, input) {
      return repository.transaction(async (repo) => {
        if (input.projectId !== null) await requireActiveProject(repo, actor, input.projectId);
        const position = await repo.nextPosition(actor.id, input.projectId);
        return toTaskDto(await repo.create(actor.id, { ...toTaskData(input), position }));
      });
    },

    async getTaskById(actor, taskId) {
      return toTaskDto(await findOrThrow(actor, taskId));
    },

    /**
     * PATCH: non-archived tasks only (G-07). A changed `projectId` must
     * reference an active project; keeping the current one, even if that
     * project was archived since, is not a new reference.
     */
    async updateTask(actor, taskId, input) {
      if (!isUuid(taskId)) throw taskNotFound();
      return repository.transaction(async (repo) => {
        const task = await repo.lockTask(actor.id, taskId);
        if (!task) throw taskNotFound();
        if (task.archivedAt) throw taskAlreadyArchived();
        const data = toTaskData(input);
        if (input.projectId !== undefined && input.projectId !== task.projectId) {
          if (input.projectId !== null) await requireActiveProject(repo, actor, input.projectId);
          data.position = await repo.nextPosition(actor.id, input.projectId);
        }
        return toTaskDto(await repo.update(taskId, data));
      });
    },

    /** Any status to any status, including the current one; `updatedAt` always moves. */
    changeTaskStatus(actor, taskId, status) {
      return writeWhileActive(actor, taskId, { status });
    },

    archiveTask(actor, taskId) {
      return writeWhileActive(actor, taskId, { archivedAt: now() });
    },

    /** Permanent. The lock keeps a new execution of the task out until the transaction ends. */
    async deleteTask(actor, taskId) {
      if (!isUuid(taskId)) throw taskNotFound();
      await repository.transaction(async (repo) => {
        if (!(await repo.lockTask(actor.id, taskId))) throw taskNotFound();
        if (await repo.hasUnfinishedExecution(actor.id, taskId)) throw taskInUse();
        await repo.delete(taskId);
      });
    },
  };
}
