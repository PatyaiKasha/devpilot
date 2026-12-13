import { z } from 'zod';

/**
 * Resource identifier (contract §3, §5; ADR-001).
 *
 * IDs are opaque, server-generated, non-empty strings. The schema deliberately
 * does NOT validate a format (UUID, prefix, ...): storage details must not leak
 * into the contract. The backend maps malformed IDs to 404 / reference errors.
 */
export const idSchema = z.string().trim().min(1);
