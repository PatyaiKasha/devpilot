import { TASK_PRIORITIES } from '@devpilot/contracts';

/** Task statuses that count as open work (contract §8.8, G-02). */
export const OPEN_TASK_STATUSES = Object.freeze(['todo', 'in_progress', 'in_review']);

/** Priorities from most to least urgent: `urgent` → `low` (G-02). */
const PRIORITY_RANKS = TASK_PRIORITIES.toReversed();

/**
 * Read-only Overview queries over the projects and tasks tables
 * (architecture §6.7): no tables of its own, nothing written. Every query is
 * scoped by `ownerId`; archived records never count. Records leave here as
 * Prisma records and are mapped to DTOs by the service.
 *
 * @param {ReturnType<typeof import('@devpilot/database').createDbClient>} db
 */
export function createOverviewRepository(db) {
  /**
   * IDs of the focus tasks in G-02 order: overdue (`dueDate` before `today`)
   * first, then priority `urgent` → `low`, then `dueDate` ascending with no
   * date last, then `updatedAt` descending; `id` breaks the remaining ties.
   */
  async function focusTaskIds(tx, ownerId, today, limit) {
    const rows = await tx.$queryRaw`
      SELECT id FROM tasks
      WHERE owner_id = ${ownerId}::uuid
        AND archived_at IS NULL
        AND status = ANY(${OPEN_TASK_STATUSES}::text[])
      ORDER BY
        (due_date IS NOT NULL AND due_date < ${today}::date) DESC,
        array_position(${PRIORITY_RANKS}::text[], priority::text) ASC,
        due_date ASC NULLS LAST,
        updated_at DESC,
        id ASC
      LIMIT ${limit}`;
    return rows.map((row) => row.id);
  }

  return {
    /**
     * Everything the Overview shows, read in one repeatable-read snapshot so
     * the metrics and the lists agree with each other.
     *
     * @param {string} ownerId
     * @param {{ recentProjectsLimit: number, recentTasksLimit: number, today: string }} options
     *   `today` is the current UTC date, `YYYY-MM-DD`.
     */
    snapshot(ownerId, { recentProjectsLimit, recentTasksLimit, today }) {
      const activeTasks = { ownerId, archivedAt: null };
      return db.$transaction(
        async (tx) => {
          const activeProjectCount = await tx.project.count({ where: { ownerId, status: 'active' } });
          const statusGroups = await tx.task.groupBy({ by: ['status'], where: activeTasks, _count: { _all: true } });
          const recentProjects = await tx.project.findMany({
            where: { ownerId, status: 'active' },
            orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
            take: recentProjectsLimit,
          });
          const recentTasks = await tx.task.findMany({
            where: activeTasks,
            orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
            take: recentTasksLimit,
          });
          const focusIds = await focusTaskIds(tx, ownerId, today, recentTasksLimit);
          const focusRecords = await tx.task.findMany({ where: { ...activeTasks, id: { in: focusIds } } });
          const byId = new Map(focusRecords.map((task) => [task.id, task]));

          return {
            activeProjectCount,
            taskCountsByStatus: Object.fromEntries(statusGroups.map((group) => [group.status, group._count._all])),
            recentProjects,
            recentTasks,
            focusTasks: focusIds.map((id) => byId.get(id)),
          };
        },
        { isolationLevel: 'RepeatableRead' },
      );
    },
  };
}
