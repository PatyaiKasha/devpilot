import { z } from 'zod';

/**
 * User-facing text primitives (contract §9, §19). Request schemas trim before
 * validating; response schemas only check what the server already stored.
 */

/** Maximum length of any URL field (G-17). */
export const MAX_URL_LENGTH = 2048;

/** String arrays such as `techStack`, `labels`, `tags`, `capabilities` (G-04). */
export const STRING_ARRAY_LIMITS = Object.freeze({ MAX_ITEMS: 20, MAX_ITEM_LENGTH: 50 });

const emptyToNull = (value) => (value === '' ? null : value);

const hasUniqueItems = (items) => new Set(items).size === items.length;

/** Required request text: trimmed, whitespace-only rejected, `1..max` characters. */
export function requiredTextInputSchema(max) {
  return z.string().trim().min(1).max(max);
}

/**
 * Nullable request text: trimmed, at most `max` characters; an empty or
 * whitespace-only value is stored as `null` (G-16).
 */
export function nullableTextInputSchema(max) {
  return z.string().trim().max(max).nullable().transform(emptyToNull);
}

/** `http:` or `https:` URL (contract §9), at most 2,048 characters (G-17). */
export const httpUrlSchema = z.url({ protocol: /^https?$/ }).max(MAX_URL_LENGTH);

/** Nullable request URL: trimmed; empty becomes `null` (G-16), otherwise an HTTP(S) URL. */
export const nullableHttpUrlInputSchema = z
  .string()
  .trim()
  .max(MAX_URL_LENGTH)
  .nullable()
  .transform(emptyToNull)
  .pipe(httpUrlSchema.nullable());

/** Request string array (G-04): items trimmed, 1–50 characters, unique after trimming, at most 20. */
export const stringArrayInputSchema = z
  .array(z.string().trim().min(1).max(STRING_ARRAY_LIMITS.MAX_ITEM_LENGTH))
  .max(STRING_ARRAY_LIMITS.MAX_ITEMS)
  .refine(hasUniqueItems, { message: 'Items must be unique' });

/** Response string array (G-04), as stored by the server. */
export const stringArraySchema = z
  .array(z.string().min(1).max(STRING_ARRAY_LIMITS.MAX_ITEM_LENGTH))
  .max(STRING_ARRAY_LIMITS.MAX_ITEMS);

/** Maximum length of a list `q` filter (G-17). */
export const MAX_QUERY_TEXT_LENGTH = 200;

/** Optional list search `q` (contract §4, G-17): trimmed, at most 200 characters; empty means "not given". */
export const querySearchTextSchema = z
  .string()
  .trim()
  .max(MAX_QUERY_TEXT_LENGTH)
  .transform((value) => (value === '' ? undefined : value))
  .optional();
