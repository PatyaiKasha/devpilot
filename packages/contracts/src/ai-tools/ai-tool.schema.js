import { z } from 'zod';

import { listResponseSchema, successResponseSchema } from '../common/api-response.schema.js';
import { aiToolCategorySchema } from '../common/enums.schema.js';
import { idSchema } from '../common/id.schema.js';
import { paginationQueryShape } from '../common/pagination.schema.js';
import { queryBooleanSchema, sortQueryShape } from '../common/query.schema.js';
import {
  httpUrlSchema,
  nullableHttpUrlInputSchema,
  nullableTextInputSchema,
  querySearchTextSchema,
  requiredTextInputSchema,
} from '../common/text.schema.js';
import { dateTimeSchema } from '../common/timestamp.schema.js';

/** AI Tool field limits (contract §7.3). */
export const AI_TOOL_LIMITS = Object.freeze({
  NAME_MAX: 100,
  DESCRIPTION_MAX: 1000,
  NOTES_MAX: 5000,
});

/**
 * AI Tool DTO (contract §7.3): a registry entry. `isEnabled` is a registry
 * preference, not a connection state; no keys, secrets, usage or integration
 * status belong here.
 */
export const aiToolSchema = z.strictObject({
  id: idSchema,
  name: z.string().min(1).max(AI_TOOL_LIMITS.NAME_MAX),
  description: z.string().max(AI_TOOL_LIMITS.DESCRIPTION_MAX).nullable(),
  websiteUrl: httpUrlSchema.nullable(),
  category: aiToolCategorySchema,
  notes: z.string().max(AI_TOOL_LIMITS.NOTES_MAX).nullable(),
  isEnabled: z.boolean(),
  createdAt: dateTimeSchema,
  updatedAt: dateTimeSchema,
});

/** Editable fields: everything except `id` and the timestamps (contract §9). */
const editableAiToolShape = {
  name: requiredTextInputSchema(AI_TOOL_LIMITS.NAME_MAX),
  description: nullableTextInputSchema(AI_TOOL_LIMITS.DESCRIPTION_MAX),
  websiteUrl: nullableHttpUrlInputSchema,
  category: aiToolCategorySchema,
  notes: nullableTextInputSchema(AI_TOOL_LIMITS.NOTES_MAX),
  isEnabled: z.boolean(),
};

/** `POST /ai-tools` body: `name` and `category` required; text defaults to null, `isEnabled` to true (contract §7.3). */
export const createAiToolInputSchema = z.strictObject({
  name: editableAiToolShape.name,
  description: editableAiToolShape.description.default(null),
  websiteUrl: editableAiToolShape.websiteUrl.default(null),
  category: editableAiToolShape.category,
  notes: editableAiToolShape.notes.default(null),
  isEnabled: editableAiToolShape.isEnabled.default(true),
});

/** `PATCH /ai-tools/:toolId` body: a partial create payload with at least one field (contract §9). */
export const updateAiToolInputSchema = z
  .strictObject(editableAiToolShape)
  .partial()
  .refine((input) => Object.keys(input).length > 0, {
    message: 'At least one editable field is required',
  });

export const AI_TOOL_SORT_FIELDS = Object.freeze(['name', 'createdAt', 'updatedAt']);

/** `GET /ai-tools` query (contract §8.3, G-03, G-11, G-17). Filters combine with AND. */
export const listAiToolsQuerySchema = z.strictObject({
  ...paginationQueryShape,
  q: querySearchTextSchema,
  category: aiToolCategorySchema.optional(),
  isEnabled: queryBooleanSchema.optional(),
  ...sortQueryShape(AI_TOOL_SORT_FIELDS),
});

/** Path params of `/ai-tools/:toolId` routes. */
export const aiToolIdParamsSchema = z.strictObject({ toolId: idSchema });

/** `{ data: AITool }`: create, get and update. */
export const aiToolResponseSchema = successResponseSchema(aiToolSchema);

/** `{ data: AITool[], meta }`: `GET /ai-tools`. */
export const aiToolListResponseSchema = listResponseSchema(aiToolSchema);
