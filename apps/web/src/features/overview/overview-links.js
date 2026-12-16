// Where each part of the Overview leads: a metric or a status opens the list
// it counts, filtered the same way (MVP plan Epic 5). The queries use the
// list pages' own URL format (task-list-query.js, project-list-query.js).
import { DEFAULT_LIST_PARAMS as TASK_DEFAULTS, toRouterQuery as toTasksQuery } from '../tasks/task-list-query.js';

const tasksHref = (filters) => ({ pathname: '/tasks', query: toTasksQuery({ ...TASK_DEFAULTS, ...filters }) });

/** Active projects: the Projects list, whose default filter is `active`. */
export const ACTIVE_PROJECTS_HREF = '/projects';

/**
 * Open tasks: the Tasks list. The list filters one status at a time
 * (contract §8.2): it shows every non-archived task; closed ones are muted
 * and "Tasks by status" links to each status.
 */
export const OPEN_TASKS_HREF = '/tasks';

/** The Tasks list filtered by one status. */
export function tasksWithStatusHref(status) {
  return tasksHref({ status });
}

/** Where a task lives: its project's Tasks tab, or the global tasks (G-09). */
export function taskListHref(task) {
  if (task.projectId === null) return tasksHref({ projectId: null });
  return { pathname: '/projects/[projectId]/tasks', query: { projectId: task.projectId } };
}

export function projectHref(project) {
  return { pathname: '/projects/[projectId]', query: { projectId: project.id } };
}

/** No active project and no task at all: the Overview guides to the first project instead. */
export function isFirstUse(overview) {
  return (
    overview.metrics.activeProjectCount === 0 && overview.tasksByStatus.every((item) => item.count === 0)
  );
}
