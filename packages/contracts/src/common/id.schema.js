import { z } from 'zod';

/**
 * Resource identifier (contract §3, §5; ADR-001).
 *
 * IDs are opaque, server-generated, non-empty strings. The schema deliberately
 * does NOT validate a format (UUID, prefix, ...): storage details must not leak
 * into the contract. The backend maps malformed IDs to 404 / reference errors.
 */
export const idSchema = z.string().trim().min(1);

/** Reference arrays such as `projectIds` and `knowledgeDocumentIds` (G-05). */
export const REFERENCE_ARRAY_LIMITS = Object.freeze({ MAX_ITEMS: 50 });

/**
 * Array of references (G-05): unique IDs, at most 50. Only the shape is
 * checked here; the service checks that every ID exists, belongs to the
 * actor and is not archived (contract §7.6, G-08).
 */
export const referenceIdArraySchema = z
  .array(idSchema)
  .max(REFERENCE_ARRAY_LIMITS.MAX_ITEMS)
  .refine((ids) => new Set(ids).size === ids.length, { message: 'IDs must be unique' });
