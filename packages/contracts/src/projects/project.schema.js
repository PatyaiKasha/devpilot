import { z } from 'zod';

import { listResponseSchema, successResponseSchema } from '../common/api-response.schema.js';
import { PROJECT_STATUSES, projectStatusSchema } from '../common/enums.schema.js';
import { idSchema } from '../common/id.schema.js';
import { paginationQueryShape } from '../common/pagination.schema.js';
import { sortQueryShape } from '../common/query.schema.js';
import {
  httpUrlSchema,
  nullableHttpUrlInputSchema,
  nullableTextInputSchema,
  querySearchTextSchema,
  requiredTextInputSchema,
  stringArrayInputSchema,
  stringArraySchema,
} from '../common/text.schema.js';
import { dateTimeSchema } from '../common/timestamp.schema.js';
import { localPathSchema, nullableLocalPathInputSchema } from '../executions/execution.schema.js';

/** Project field limits (contract §7.1, G-17). */
export const PROJECT_LIMITS = Object.freeze({
  NAME_MAX: 100,
  DESCRIPTION_MAX: 2000,
  INSTRUCTIONS_MAX: 20000,
});

/**
 * Project DTO (contract §7.1), as the API returns it. `status` and the
 * timestamps are server-managed: `archivedAt` is null exactly while active.
 */
export const projectSchema = z
  .strictObject({
    id: idSchema,
    name: z.string().min(1).max(PROJECT_LIMITS.NAME_MAX),
    description: z.string().max(PROJECT_LIMITS.DESCRIPTION_MAX).nullable(),
    status: projectStatusSchema,
    techStack: stringArraySchema,
    repositoryUrl: httpUrlSchema.nullable(),
    localPath: localPathSchema.nullable(),
    instructions: z.string().max(PROJECT_LIMITS.INSTRUCTIONS_MAX).nullable(),
    createdAt: dateTimeSchema,
    updatedAt: dateTimeSchema,
    archivedAt: dateTimeSchema.nullable(),
  })
  .refine((project) => (project.status === 'archived') === (project.archivedAt !== null), {
    message: 'archivedAt must be set exactly when status is archived',
    path: ['archivedAt'],
  });

/** Editable fields: everything except `id`, `status` and the timestamps (contract §9). */
const editableProjectShape = {
  name: requiredTextInputSchema(PROJECT_LIMITS.NAME_MAX),
  description: nullableTextInputSchema(PROJECT_LIMITS.DESCRIPTION_MAX),
  techStack: stringArrayInputSchema,
  repositoryUrl: nullableHttpUrlInputSchema,
  localPath: nullableLocalPathInputSchema,
  instructions: nullableTextInputSchema(PROJECT_LIMITS.INSTRUCTIONS_MAX),
};

/** `POST /projects` body: `name` required; the rest default to null or `[]` (contract §7.1). */
export const createProjectInputSchema = z.strictObject({
  name: editableProjectShape.name,
  description: editableProjectShape.description.default(null),
  techStack: editableProjectShape.techStack.default([]),
  repositoryUrl: editableProjectShape.repositoryUrl.default(null),
  localPath: editableProjectShape.localPath.default(null),
  instructions: editableProjectShape.instructions.default(null),
});

/**
 * `PATCH /projects/:projectId` body: a partial create payload with at least one
 * field (contract §9). Omitted fields stay unchanged; arrays replace as a whole.
 */
export const updateProjectInputSchema = z
  .strictObject(editableProjectShape)
  .partial()
  .refine((input) => Object.keys(input).length > 0, {
    message: 'At least one editable field is required',
  });

/** `status` filter of `GET /projects`: a project status or `all` (contract §8.1). */
export const PROJECT_STATUS_FILTERS = Object.freeze([...PROJECT_STATUSES, 'all']);
export const projectStatusFilterSchema = z.enum(PROJECT_STATUS_FILTERS);

export const PROJECT_SORT_FIELDS = Object.freeze(['name', 'createdAt', 'updatedAt']);

/** `GET /projects` query (contract §8.1, G-03, G-17). */
export const listProjectsQuerySchema = z.strictObject({
  ...paginationQueryShape,
  status: projectStatusFilterSchema.default('active'),
  q: querySearchTextSchema,
  ...sortQueryShape(PROJECT_SORT_FIELDS),
});

/** Path params of `/projects/:projectId` routes. */
export const projectIdParamsSchema = z.strictObject({ projectId: idSchema });

/** `{ data: Project }`: create, get, update, archive and restore. */
export const projectResponseSchema = successResponseSchema(projectSchema);

/** `{ data: Project[], meta }`: `GET /projects`. */
export const projectListResponseSchema = listResponseSchema(projectSchema);
