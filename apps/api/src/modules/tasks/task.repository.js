import { TASK_PRIORITIES } from '@devpilot/contracts';

import { toDbDate } from './task.mapper.js';

/** Gap between appended tasks (G-12): the first task of a scope gets 1000. */
export const POSITION_STEP = 1000;

/**
 * `GET /tasks` filters → Prisma `where` (contract §8.2, G-06, G-09, G-10).
 * Archived tasks are never listed; `projectId: null` selects global tasks;
 * the due-date bounds are inclusive.
 */
function listWhere(ownerId, { projectId, status, priority, q, dueBefore, dueAfter }) {
  return {
    ownerId,
    archivedAt: null,
    ...(projectId === undefined ? {} : { projectId }),
    ...(status ? { status } : {}),
    ...(priority ? { priority } : {}),
    ...(q
      ? {
          OR: [
            { title: { contains: q, mode: 'insensitive' } },
            { description: { contains: q, mode: 'insensitive' } },
          ],
        }
      : {}),
    ...(dueBefore || dueAfter
      ? {
          dueDate: {
            ...(dueAfter ? { gte: toDbDate(dueAfter) } : {}),
            ...(dueBefore ? { lte: toDbDate(dueBefore) } : {}),
          },
        }
      : {}),
  };
}

/**
 * Order of a list page. `id` breaks ties, so pages never overlap or skip
 * records. Tasks without a due date come last in both directions.
 */
function listOrderBy(sortBy, sortOrder) {
  const primary = sortBy === 'dueDate' ? { dueDate: { sort: sortOrder, nulls: 'last' } } : { [sortBy]: sortOrder };
  return [primary, { id: sortOrder }];
}

/**
 * Writes that run inside one transaction (`tx`): row locks keep the checks
 * and the write consistent with concurrent archive, delete, PATCH and create calls.
 */
function transactionRepository(tx) {
  return {
    /**
     * The actor's project with a share lock, or null. Archiving it waits
     * until this transaction ends, so a task is never added to a project
     * that is archived meanwhile.
     *
     * @returns {Promise<{ status: string } | null>}
     */
    async lockProject(ownerId, projectId) {
      const rows = await tx.$queryRaw`
        SELECT status FROM projects
        WHERE id = ${projectId}::uuid AND owner_id = ${ownerId}::uuid
        FOR SHARE`;
      return rows[0] ?? null;
    },

    /** The actor's task, locked for update until the transaction ends, or null. */
    async lockTask(ownerId, id) {
      const rows = await tx.$queryRaw`
        SELECT id FROM tasks
        WHERE id = ${id}::uuid AND owner_id = ${ownerId}::uuid
        FOR UPDATE`;
      return rows.length === 0 ? null : tx.task.findFirst({ where: { id, ownerId } });
    },

    /**
     * The position that appends a task to a scope (G-12): the maximum among
     * non-archived tasks of the same project (or of the global tasks) plus
     * the step. An advisory lock per scope makes concurrent appends wait, so
     * two tasks never get the same position.
     */
    async nextPosition(ownerId, projectId) {
      const scope = `tasks:${ownerId}:${projectId ?? 'global'}`;
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${scope}, 0))`;
      const { _max } = await tx.task.aggregate({
        _max: { position: true },
        where: { ownerId, projectId, archivedAt: null },
      });
      return (_max.position ?? 0) + POSITION_STEP;
    },

    create(ownerId, data) {
      return tx.task.create({ data: { ...data, ownerId, status: 'todo', archivedAt: null } });
    },

    /** Updates a task this transaction has locked (owner already checked). */
    update(id, data) {
      return tx.task.update({ where: { id }, data });
    },

    /**
     * Whether an execution of this task is queued or being run. The lock on
     * the task makes a new execution of it wait until the transaction ends.
     */
    async hasUnfinishedExecution(ownerId, taskId) {
      return (await tx.agentExecution.count({ where: { ownerId, taskId, finishedAt: null } })) > 0;
    },

    /** Deletes a task this transaction has locked; the database clears `taskId` of its executions. */
    async delete(id) {
      await tx.task.delete({ where: { id } });
    },
  };
}

/**
 * Tasks persistence (architecture §5.4, §6.2). Every query is scoped by
 * `ownerId`; records leave here as Prisma records and are mapped to DTOs by
 * the service. Sort fields come from the contract's allow-list only.
 *
 * @param {ReturnType<typeof import('@devpilot/database').createDbClient>} db
 */
export function createTaskRepository(db) {
  /**
   * `sortBy=priority`: the stored values are words, so the database cannot
   * order them by rank. The page is cut from the per-priority groups, in
   * rank order (`low` → `urgent` ascending), with at most one query per
   * group it spans. One snapshot, so the counts match the rows.
   */
  function listByPriority(where, { page, pageSize, sortOrder }) {
    const ranks = sortOrder === 'asc' ? TASK_PRIORITIES : TASK_PRIORITIES.toReversed();
    return db.$transaction(
      async (tx) => {
        const groups = await tx.task.groupBy({ by: ['priority'], where, _count: { _all: true } });
        const counts = new Map(groups.map((group) => [group.priority, group._count._all]));
        const items = [];
        let skip = (page - 1) * pageSize;
        for (const priority of ranks) {
          const count = counts.get(priority) ?? 0;
          const take = pageSize - items.length;
          if (take === 0) break;
          if (skip >= count) {
            skip -= count;
            continue;
          }
          items.push(
            ...(await tx.task.findMany({ where: { ...where, priority }, orderBy: [{ id: sortOrder }], skip, take })),
          );
          skip = 0;
        }
        const totalItems = [...counts.values()].reduce((sum, count) => sum + count, 0);
        return { items, totalItems };
      },
      { isolationLevel: 'RepeatableRead' },
    );
  }

  return {
    /**
     * @param {string} ownerId
     * @param {{ page: number, pageSize: number, projectId?: string | null, status?: string,
     *   priority?: string, q?: string, dueBefore?: string, dueAfter?: string,
     *   sortBy: 'createdAt'|'updatedAt'|'dueDate'|'priority'|'position', sortOrder: 'asc'|'desc' }} query
     */
    async list(ownerId, query) {
      const where = listWhere(ownerId, query);
      if (query.sortBy === 'priority') return listByPriority(where, query);
      const { page, pageSize, sortBy, sortOrder } = query;
      const [items, totalItems] = await db.$transaction([
        db.task.findMany({
          where,
          orderBy: listOrderBy(sortBy, sortOrder),
          skip: (page - 1) * pageSize,
          take: pageSize,
        }),
        db.task.count({ where }),
      ]);
      return { items, totalItems };
    },

    findById(ownerId, id) {
      return db.task.findFirst({ where: { id, ownerId } });
    },

    /** The latest non-archived task imported from this Jira issue, or null (ADR-007). */
    findByJiraUrl(ownerId, jiraUrl) {
      return db.task.findFirst({ where: { ownerId, jiraUrl, archivedAt: null }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }] });
    },

    /** Whether the actor has this project, active or archived (the list filter). */
    async projectExists(ownerId, projectId) {
      return (await db.project.count({ where: { id: projectId, ownerId } })) > 0;
    },

    /** Runs `work` with the transaction-scoped writes in one transaction. */
    transaction(work) {
      return db.$transaction((tx) => work(transactionRepository(tx)));
    },

    /**
     * Updates the task only while it is not archived; returns the updated
     * record, or null when no task matched (unknown, or archived). One
     * transaction: the row stays locked from the update to the read.
     */
    updateWhereActive(ownerId, id, data) {
      return db.$transaction(async (tx) => {
        const { count } = await tx.task.updateMany({ where: { id, ownerId, archivedAt: null }, data });
        return count === 0 ? null : tx.task.findFirst({ where: { id, ownerId } });
      });
    },
  };
}
