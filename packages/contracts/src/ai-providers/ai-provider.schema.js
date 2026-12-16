import { z } from 'zod';

import { listResponseSchema, successResponseSchema } from '../common/api-response.schema.js';
import { idSchema } from '../common/id.schema.js';
import { paginationQueryShape } from '../common/pagination.schema.js';
import { sortQueryShape } from '../common/query.schema.js';
import {
  httpUrlSchema,
  nullableHttpUrlInputSchema,
  nullableTextInputSchema,
  querySearchTextSchema,
  requiredTextInputSchema,
} from '../common/text.schema.js';
import { dateTimeSchema } from '../common/timestamp.schema.js';

/** AI Provider field limits (contract §7.4). */
export const AI_PROVIDER_LIMITS = Object.freeze({
  NAME_MAX: 100,
  NOTES_MAX: 2000,
});

/**
 * AI Provider DTO (contract §7.4): catalog data only, not a connection or
 * credential record.
 */
export const aiProviderSchema = z.strictObject({
  id: idSchema,
  name: z.string().min(1).max(AI_PROVIDER_LIMITS.NAME_MAX),
  websiteUrl: httpUrlSchema.nullable(),
  notes: z.string().max(AI_PROVIDER_LIMITS.NOTES_MAX).nullable(),
  createdAt: dateTimeSchema,
  updatedAt: dateTimeSchema,
});

/** Editable fields: everything except `id` and the timestamps (contract §9). */
const editableAiProviderShape = {
  name: requiredTextInputSchema(AI_PROVIDER_LIMITS.NAME_MAX),
  websiteUrl: nullableHttpUrlInputSchema,
  notes: nullableTextInputSchema(AI_PROVIDER_LIMITS.NOTES_MAX),
};

/** `POST /ai-providers` body: `name` required; the rest default to null (contract §7.4). */
export const createAiProviderInputSchema = z.strictObject({
  name: editableAiProviderShape.name,
  websiteUrl: editableAiProviderShape.websiteUrl.default(null),
  notes: editableAiProviderShape.notes.default(null),
});

/** `PATCH /ai-providers/:providerId` body: a partial create payload with at least one field (contract §9). */
export const updateAiProviderInputSchema = z
  .strictObject(editableAiProviderShape)
  .partial()
  .refine((input) => Object.keys(input).length > 0, {
    message: 'At least one editable field is required',
  });

export const AI_PROVIDER_SORT_FIELDS = Object.freeze(['name', 'createdAt', 'updatedAt']);

/** `GET /ai-providers` query (contract §8.4, G-03, G-17). */
export const listAiProvidersQuerySchema = z.strictObject({
  ...paginationQueryShape,
  q: querySearchTextSchema,
  ...sortQueryShape(AI_PROVIDER_SORT_FIELDS),
});

/** Path params of `/ai-providers/:providerId` routes. */
export const aiProviderIdParamsSchema = z.strictObject({ providerId: idSchema });

/** `{ data: AIProvider }`: create and update. */
export const aiProviderResponseSchema = successResponseSchema(aiProviderSchema);

/** `{ data: AIProvider[], meta }`: `GET /ai-providers`. */
export const aiProviderListResponseSchema = listResponseSchema(aiProviderSchema);
