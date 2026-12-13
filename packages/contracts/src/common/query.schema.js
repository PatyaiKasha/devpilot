import { z } from 'zod';

import { idSchema } from './id.schema.js';

/**
 * Query-string primitives (contract §4, §19). Query values arrive as strings;
 * these helpers parse them strictly instead of coercing silently.
 */

const DIGITS = /^\d+$/;

/** Positive-integer query value: `"2"` → 2. Rejects `""`, `"1.5"`, `"1e2"`, `"abc"`. */
export const queryIntSchema = z.preprocess(
  (value) => (typeof value === 'string' && DIGITS.test(value) ? Number(value) : value),
  z.number().int(),
);

/** Boolean query value (G-11): only `"true"` / `"false"` (or real booleans). */
export const queryBooleanSchema = z.preprocess(
  (value) => {
    if (value === 'true') return true;
    if (value === 'false') return false;
    return value;
  },
  z.boolean(),
);

/** Reference filter where the literal `null` selects global records (G-09). */
export const queryNullableIdSchema = z.preprocess(
  (value) => (value === 'null' ? null : value),
  idSchema.nullable(),
);

export const SORT_ORDERS = Object.freeze(['asc', 'desc']);
export const sortOrderSchema = z.enum(SORT_ORDERS);

/**
 * `sortBy` / `sortOrder` query fields for a list endpoint. Every endpoint
 * allow-lists its own sort fields (contract §4). Default: `updatedAt` / `desc` (G-03).
 */
export function sortQueryShape(sortFields, { defaultSortBy = 'updatedAt', defaultSortOrder = 'desc' } = {}) {
  if (!sortFields.includes(defaultSortBy)) {
    throw new Error(`defaultSortBy "${defaultSortBy}" is not one of: ${sortFields.join(', ')}`);
  }
  return {
    sortBy: z.enum(sortFields).default(defaultSortBy),
    sortOrder: sortOrderSchema.default(defaultSortOrder),
  };
}
