import { z } from 'zod';

import { listResponseSchema } from '../common/api-response.schema.js';
import { idSchema } from '../common/id.schema.js';
import { paginationQueryShape } from '../common/pagination.schema.js';
import { dateTimeSchema } from '../common/timestamp.schema.js';

/** Search limits (contract §8.9, G-21). */
export const SEARCH_LIMITS = Object.freeze({
  Q_MIN: 2,
  Q_MAX: 200,
  TITLE_MAX: 200,
  EXCERPT_MAX: 200,
});

/** Searchable record types, in the order of contract §8.9. */
export const SEARCH_TYPES = Object.freeze(['projects', 'tasks', 'knowledge', 'ai-tools', 'ai-models', 'agent-profiles']);
export const searchTypeSchema = z.enum(SEARCH_TYPES);

/**
 * The frontend address of a search result (G-21): a record's own page, or
 * the list page with the record's ID for records without one.
 */
export function searchResultUrl(type, id) {
  const encoded = encodeURIComponent(id);
  switch (type) {
    case 'projects':
      return `/projects/${encoded}`;
    case 'tasks':
      return `/tasks?taskId=${encoded}`;
    case 'knowledge':
      return `/knowledge/${encoded}`;
    case 'ai-tools':
      return `/tools?toolId=${encoded}`;
    case 'ai-models':
      return `/models?modelId=${encoded}`;
    case 'agent-profiles':
      return `/agents/${encoded}`;
    default:
      throw new Error(`Unknown search type: ${type}`);
  }
}

/**
 * `types` query value (G-21): comma-separated, each value trimmed. An
 * unknown, empty or repeated value is invalid; a repeated parameter
 * (`types=a&types=b`) is not supported (contract §4). Omitted: every type.
 */
const searchTypesQuerySchema = z
  .string()
  .transform((value) => value.split(',').map((item) => item.trim()))
  .pipe(
    z
      .array(searchTypeSchema)
      .min(1)
      .refine((types) => new Set(types).size === types.length, { message: 'Search types must be unique' }),
  )
  .default([...SEARCH_TYPES]);

/**
 * `GET /search` query (contract §8.9, G-14, G-21). `q` is required, trimmed,
 * 2–200 characters. There is no `sortBy` / `sortOrder`: results are ordered
 * by relevance, then `updatedAt` descending (G-14).
 */
export const searchQuerySchema = z.strictObject({
  q: z.string().trim().min(SEARCH_LIMITS.Q_MIN).max(SEARCH_LIMITS.Q_MAX),
  types: searchTypesQuerySchema,
  ...paginationQueryShape,
});

/**
 * One search result (contract §8.9, G-21). `excerpt` is null or a short
 * plain-text extract: never a full document body, never an agent profile's
 * instructions. `url` must be the result's frontend address (`searchResultUrl`).
 */
export const searchResultSchema = z
  .strictObject({
    type: searchTypeSchema,
    id: idSchema,
    title: z.string().min(1).max(SEARCH_LIMITS.TITLE_MAX),
    excerpt: z.string().min(1).max(SEARCH_LIMITS.EXCERPT_MAX).nullable(),
    url: z.string(),
    updatedAt: dateTimeSchema,
  })
  .refine((result) => result.url === searchResultUrl(result.type, result.id), {
    message: 'url must be the frontend address of the result (G-21)',
    path: ['url'],
  });

/** `{ data: SearchResult[], meta }`: `GET /search`. */
export const searchResponseSchema = listResponseSchema(searchResultSchema);
