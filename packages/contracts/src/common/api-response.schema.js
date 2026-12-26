import { z } from 'zod';

import { paginationMetaSchema } from './pagination.schema.js';

/**
 * Success envelopes (contract §3). Bare and enveloped shapes are never mixed.
 * Envelopes are strict: unexpected top-level keys are rejected.
 */

/** Single-resource or aggregate response: `{ data: ... }`. */
export function successResponseSchema(dataSchema) {
  return z.strictObject({ data: dataSchema });
}

/** `204 No Content`: no body. `null` is how JSON Schema and OpenAPI express it. */
export const noContentResponseSchema = z.null().describe('No content');

/** Collection response: `{ data: [...], meta: { page, pageSize, totalItems, totalPages } }`. */
export function listResponseSchema(itemSchema) {
  return z.strictObject({
    data: z.array(itemSchema),
    meta: paginationMetaSchema,
  });
}
