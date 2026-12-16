import { z } from 'zod';

import { successResponseSchema } from '../common/api-response.schema.js';
import { TASK_STATUSES, taskStatusSchema } from '../common/enums.schema.js';
import { queryIntSchema } from '../common/query.schema.js';
import { projectSchema } from '../projects/project.schema.js';
import { taskSchema } from '../tasks/task.schema.js';

/** Limits of the Overview recent lists (contract §8.8). */
export const OVERVIEW_LIMITS = Object.freeze({
  DEFAULT_RECENT_LIMIT: 5,
  MAX_RECENT_LIMIT: 10,
});

const recentLimitQuerySchema = queryIntSchema
  .pipe(z.number().min(1).max(OVERVIEW_LIMITS.MAX_RECENT_LIMIT))
  .default(OVERVIEW_LIMITS.DEFAULT_RECENT_LIMIT);

/**
 * `GET /overview` query (contract §8.8): `recentProjectsLimit` and
 * `recentTasksLimit`, each an integer 1–10, default 5. `recentTasksLimit`
 * also caps `myFocusTasks` (G-02).
 */
export const overviewQuerySchema = z.strictObject({
  recentProjectsLimit: recentLimitQuerySchema,
  recentTasksLimit: recentLimitQuerySchema,
});

const countSchema = z.number().int().min(0);

/** Headline metrics (contract §8.8). Archived records are excluded. */
export const overviewMetricsSchema = z.strictObject({
  activeProjectCount: countSchema,
  openTaskCount: countSchema,
  completedTaskCount: countSchema,
});

export const taskStatusCountSchema = z.strictObject({
  status: taskStatusSchema,
  count: countSchema,
});

/** All five task statuses in enum order, zero counts included (G-13). */
export const tasksByStatusSchema = z
  .array(taskStatusCountSchema)
  .refine(
    (items) =>
      items.length === TASK_STATUSES.length && items.every((item, index) => item.status === TASK_STATUSES[index]),
    { message: `tasksByStatus must list every status once, in order: ${TASK_STATUSES.join(', ')}` },
  );

/**
 * Builds `tasksByStatus` from a partial `{ [status]: count }` map: every
 * status in enum order, missing ones as 0 (G-13).
 */
export function buildTasksByStatus(counts = {}) {
  return TASK_STATUSES.map((status) => ({ status, count: counts[status] ?? 0 }));
}

const recentList = (itemSchema) => z.array(itemSchema).max(OVERVIEW_LIMITS.MAX_RECENT_LIMIT);

/**
 * Overview data (contract §8.8, G-01, G-02, G-13). The lists carry full
 * Project / Task DTOs. Recent lists are ordered by `updatedAt` descending;
 * `myFocusTasks` follows G-02. Only persisted values: no AI sessions, tokens,
 * costs or agent activity.
 */
export const overviewSchema = z.strictObject({
  metrics: overviewMetricsSchema,
  tasksByStatus: tasksByStatusSchema,
  recentProjects: recentList(projectSchema),
  recentTasks: recentList(taskSchema),
  myFocusTasks: recentList(taskSchema),
});

/** `{ data: Overview }`: `GET /overview`. */
export const overviewResponseSchema = successResponseSchema(overviewSchema);
