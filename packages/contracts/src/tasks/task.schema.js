import { z } from 'zod';

import { listResponseSchema, successResponseSchema } from '../common/api-response.schema.js';
import { taskPrioritySchema, taskStatusSchema } from '../common/enums.schema.js';
import { idSchema } from '../common/id.schema.js';
import { paginationQueryShape } from '../common/pagination.schema.js';
import { queryNullableIdSchema, sortQueryShape } from '../common/query.schema.js';
import {
  nullableTextInputSchema,
  querySearchTextSchema,
  requiredTextInputSchema,
  stringArrayInputSchema,
  stringArraySchema,
} from '../common/text.schema.js';
import { dateOnlySchema, dateTimeSchema } from '../common/timestamp.schema.js';

/** Task field limits (contract §7.2). */
export const TASK_LIMITS = Object.freeze({
  TITLE_MAX: 200,
  DESCRIPTION_MAX: 10000,
});

/**
 * Task DTO (contract §7.2), as the API returns it. `projectId: null` is a
 * global task. `status` changes only through the status endpoint; `position`
 * and the timestamps are server-managed. `archivedAt` is null while active.
 */
export const taskSchema = z.strictObject({
  id: idSchema,
  projectId: idSchema.nullable(),
  title: z.string().min(1).max(TASK_LIMITS.TITLE_MAX),
  description: z.string().max(TASK_LIMITS.DESCRIPTION_MAX).nullable(),
  status: taskStatusSchema,
  priority: taskPrioritySchema,
  dueDate: dateOnlySchema.nullable(),
  labels: stringArraySchema,
  position: z.number(),
  createdAt: dateTimeSchema,
  updatedAt: dateTimeSchema,
  archivedAt: dateTimeSchema.nullable(),
});

/**
 * Editable fields (contract §7.2, §9): not `id`, `status`, `position` or the
 * timestamps. `projectId` is a reference: the service checks that the project
 * exists, belongs to the actor and is active.
 */
const editableTaskShape = {
  projectId: idSchema.nullable(),
  title: requiredTextInputSchema(TASK_LIMITS.TITLE_MAX),
  description: nullableTextInputSchema(TASK_LIMITS.DESCRIPTION_MAX),
  priority: taskPrioritySchema,
  dueDate: dateOnlySchema.nullable(),
  labels: stringArrayInputSchema,
};

/**
 * `POST /tasks` body: `title` required; `projectId` null or omitted makes a
 * global task. New tasks start as `todo` (contract §7.2): status is not accepted here.
 */
export const createTaskInputSchema = z.strictObject({
  projectId: editableTaskShape.projectId.default(null),
  title: editableTaskShape.title,
  description: editableTaskShape.description.default(null),
  priority: editableTaskShape.priority.default('medium'),
  dueDate: editableTaskShape.dueDate.default(null),
  labels: editableTaskShape.labels.default([]),
});

/**
 * `PATCH /tasks/:taskId` body: a partial create payload with at least one
 * field (contract §9). Omitted fields stay unchanged; arrays replace as a whole.
 */
export const updateTaskInputSchema = z
  .strictObject(editableTaskShape)
  .partial()
  .refine((input) => Object.keys(input).length > 0, {
    message: 'At least one editable field is required',
  });

/** `PATCH /tasks/:taskId/status` body (contract §8.2). */
export const updateTaskStatusInputSchema = z.strictObject({ status: taskStatusSchema });

export const TASK_SORT_FIELDS = Object.freeze(['createdAt', 'updatedAt', 'dueDate', 'priority', 'position']);

/**
 * `GET /tasks` query (contract §8.2, G-03, G-06, G-09, G-10, G-17). Filters
 * combine with AND. `projectId=null` selects global tasks; omitted means all.
 * `dueBefore`/`dueAfter` are inclusive. Archived tasks are never listed (G-06).
 */
export const listTasksQuerySchema = z.strictObject({
  ...paginationQueryShape,
  projectId: queryNullableIdSchema.optional(),
  status: taskStatusSchema.optional(),
  priority: taskPrioritySchema.optional(),
  q: querySearchTextSchema,
  dueBefore: dateOnlySchema.optional(),
  dueAfter: dateOnlySchema.optional(),
  ...sortQueryShape(TASK_SORT_FIELDS),
});

/** Path params of `/tasks/:taskId` routes. */
export const taskIdParamsSchema = z.strictObject({ taskId: idSchema });

/** `{ data: Task }`: create, get, update, status change and archive. */
export const taskResponseSchema = successResponseSchema(taskSchema);

/** `{ data: Task[], meta }`: `GET /tasks`. */
export const taskListResponseSchema = listResponseSchema(taskSchema);
