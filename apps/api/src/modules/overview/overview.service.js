import { buildTasksByStatus } from '@devpilot/contracts';

import { toProjectDto } from '../projects/project.mapper.js';
import { toTaskDto } from '../tasks/task.mapper.js';

import { OPEN_TASK_STATUSES } from './overview.repository.js';

/**
 * The Overview use case (contract §8.8, architecture §6.7, G-01, G-02,
 * G-13). Every value comes from persisted records of the actor:
 *
 * - archived projects and tasks are left out of every metric and list;
 * - `openTaskCount` counts `todo`, `in_progress` and `in_review`,
 *   `completedTaskCount` counts `done`; `cancelled` is in neither;
 * - `tasksByStatus` lists all five statuses, zero counts included;
 * - recent lists are the most recently updated active records;
 * - `myFocusTasks` follows G-02, with "today" as the current UTC date.
 *
 * Nothing about AI sessions, tokens, costs or agents.
 *
 * @param {{ repository: ReturnType<typeof import('./overview.repository.js').createOverviewRepository>,
 *   now?: () => Date }} deps
 */
export function createOverviewService({ repository, now = () => new Date() }) {
  return {
    /** @param {{ recentProjectsLimit: number, recentTasksLimit: number }} query */
    async getOverview(actor, { recentProjectsLimit, recentTasksLimit }) {
      const today = now().toISOString().slice(0, 10);
      const snapshot = await repository.snapshot(actor.id, { recentProjectsLimit, recentTasksLimit, today });
      const tasksByStatus = buildTasksByStatus(snapshot.taskCountsByStatus);
      const countOf = (statuses) =>
        tasksByStatus.filter((item) => statuses.includes(item.status)).reduce((sum, item) => sum + item.count, 0);

      return {
        metrics: {
          activeProjectCount: snapshot.activeProjectCount,
          openTaskCount: countOf(OPEN_TASK_STATUSES),
          completedTaskCount: countOf(['done']),
        },
        tasksByStatus,
        recentProjects: snapshot.recentProjects.map(toProjectDto),
        recentTasks: snapshot.recentTasks.map(toTaskDto),
        myFocusTasks: snapshot.focusTasks.map(toTaskDto),
      };
    },
  };
}
