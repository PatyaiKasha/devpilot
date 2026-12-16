import { z } from 'zod';

import { listResponseSchema, successResponseSchema } from '../common/api-response.schema.js';
import { idSchema } from '../common/id.schema.js';
import { paginationQueryShape } from '../common/pagination.schema.js';
import { queryBooleanSchema, sortQueryShape } from '../common/query.schema.js';
import {
  nullableTextInputSchema,
  querySearchTextSchema,
  requiredTextInputSchema,
  stringArrayInputSchema,
  stringArraySchema,
} from '../common/text.schema.js';
import { dateTimeSchema } from '../common/timestamp.schema.js';

/** AI Model field limits (contract §7.5, G-18). */
export const AI_MODEL_LIMITS = Object.freeze({
  NAME_MAX: 120,
  MODEL_KEY_MAX: 120,
  DESCRIPTION_MAX: 2000,
  NOTES_MAX: 5000,
  /** `NUMERIC(14,6)`: 8 integer and 6 fractional digits (G-18). */
  PRICE_MAX: 99_999_999.999999,
  PRICE_DECIMAL_PLACES: 6,
  /** `INTEGER` (G-18). */
  CONTEXT_WINDOW_MAX: 2_147_483_647,
});

export const DEFAULT_CURRENCY = 'USD';

/** ISO 4217-shaped currency code: exactly three uppercase letters, not checked against the list (G-15). */
export const currencySchema = z.string().regex(/^[A-Z]{3}$/, 'Expected three uppercase letters');

/**
 * Decimal places of a number, from its shortest round-trip form. Numbers
 * below 1e-6 print in exponent form and always have more than 6.
 */
function decimalPlaces(value) {
  const text = String(value);
  if (text.includes('e-')) return Infinity;
  const fraction = text.split('.')[1];
  return fraction ? fraction.length : 0;
}

/** Response price: null is unknown, never zero (contract §7.5). */
const priceSchema = z.number().min(0).max(AI_MODEL_LIMITS.PRICE_MAX);

/** Request price (G-18): non-negative, at most 99,999,999.999999, at most 6 decimal places. */
const priceInputSchema = priceSchema.refine(
  (value) => decimalPlaces(value) <= AI_MODEL_LIMITS.PRICE_DECIMAL_PLACES,
  { message: `At most ${AI_MODEL_LIMITS.PRICE_DECIMAL_PLACES} decimal places` },
);

const contextWindowSchema = z.number().int().positive().max(AI_MODEL_LIMITS.CONTEXT_WINDOW_MAX);

/**
 * AI Model DTO (contract §7.5). Prices, capabilities and context window are
 * user-maintained metadata, not live or verified facts. A null price means
 * unknown. At most one model is preferred.
 */
export const aiModelSchema = z.strictObject({
  id: idSchema,
  providerId: idSchema,
  name: z.string().min(1).max(AI_MODEL_LIMITS.NAME_MAX),
  modelKey: z.string().min(1).max(AI_MODEL_LIMITS.MODEL_KEY_MAX).nullable(),
  description: z.string().max(AI_MODEL_LIMITS.DESCRIPTION_MAX).nullable(),
  capabilities: stringArraySchema,
  contextWindow: contextWindowSchema.nullable(),
  inputPricePerMillion: priceSchema.nullable(),
  outputPricePerMillion: priceSchema.nullable(),
  currency: currencySchema,
  notes: z.string().max(AI_MODEL_LIMITS.NOTES_MAX).nullable(),
  isPreferred: z.boolean(),
  createdAt: dateTimeSchema,
  updatedAt: dateTimeSchema,
});

/**
 * Editable fields: everything except `id` and the timestamps (contract §9).
 * `providerId` is a reference: the service checks that the provider exists
 * and belongs to the actor (`404 PROVIDER_NOT_FOUND`). Setting `isPreferred`
 * clears the previous preferred model (contract §7.5).
 */
const editableAiModelShape = {
  providerId: idSchema,
  name: requiredTextInputSchema(AI_MODEL_LIMITS.NAME_MAX),
  modelKey: nullableTextInputSchema(AI_MODEL_LIMITS.MODEL_KEY_MAX),
  description: nullableTextInputSchema(AI_MODEL_LIMITS.DESCRIPTION_MAX),
  capabilities: stringArrayInputSchema,
  contextWindow: contextWindowSchema.nullable(),
  inputPricePerMillion: priceInputSchema.nullable(),
  outputPricePerMillion: priceInputSchema.nullable(),
  currency: z.string().trim().pipe(currencySchema),
  notes: nullableTextInputSchema(AI_MODEL_LIMITS.NOTES_MAX),
  isPreferred: z.boolean(),
};

/**
 * `POST /ai-models` body: `providerId` and `name` required; text, numbers and
 * prices default to null, `capabilities` to `[]`, `currency` to USD,
 * `isPreferred` to false (contract §7.5).
 */
export const createAiModelInputSchema = z.strictObject({
  providerId: editableAiModelShape.providerId,
  name: editableAiModelShape.name,
  modelKey: editableAiModelShape.modelKey.default(null),
  description: editableAiModelShape.description.default(null),
  capabilities: editableAiModelShape.capabilities.default([]),
  contextWindow: editableAiModelShape.contextWindow.default(null),
  inputPricePerMillion: editableAiModelShape.inputPricePerMillion.default(null),
  outputPricePerMillion: editableAiModelShape.outputPricePerMillion.default(null),
  currency: editableAiModelShape.currency.default(DEFAULT_CURRENCY),
  notes: editableAiModelShape.notes.default(null),
  isPreferred: editableAiModelShape.isPreferred.default(false),
});

/** `PATCH /ai-models/:modelId` body: a partial create payload with at least one field (contract §9). */
export const updateAiModelInputSchema = z
  .strictObject(editableAiModelShape)
  .partial()
  .refine((input) => Object.keys(input).length > 0, {
    message: 'At least one editable field is required',
  });

export const AI_MODEL_SORT_FIELDS = Object.freeze(['name', 'createdAt', 'updatedAt']);

/** `GET /ai-models` query (contract §8.5, G-03, G-11, G-17). Filters combine with AND. */
export const listAiModelsQuerySchema = z.strictObject({
  ...paginationQueryShape,
  q: querySearchTextSchema,
  providerId: idSchema.optional(),
  isPreferred: queryBooleanSchema.optional(),
  ...sortQueryShape(AI_MODEL_SORT_FIELDS),
});

/** Path params of `/ai-models/:modelId` routes. */
export const aiModelIdParamsSchema = z.strictObject({ modelId: idSchema });

/** `{ data: AIModel }`: create, get and update. */
export const aiModelResponseSchema = successResponseSchema(aiModelSchema);

/** `{ data: AIModel[], meta }`: `GET /ai-models`. */
export const aiModelListResponseSchema = listResponseSchema(aiModelSchema);
