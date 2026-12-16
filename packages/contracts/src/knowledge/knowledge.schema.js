import { z } from 'zod';

import { listResponseSchema, successResponseSchema } from '../common/api-response.schema.js';
import { deriveKnowledgeScope, knowledgeCategorySchema, knowledgeScopeSchema } from '../common/enums.schema.js';
import { idSchema } from '../common/id.schema.js';
import { paginationQueryShape } from '../common/pagination.schema.js';
import { queryNullableIdSchema, sortQueryShape } from '../common/query.schema.js';
import {
  querySearchTextSchema,
  requiredTextInputSchema,
  stringArrayInputSchema,
  stringArraySchema,
} from '../common/text.schema.js';
import { dateTimeSchema } from '../common/timestamp.schema.js';

/** Knowledge document field limits (contract §7.7). */
export const KNOWLEDGE_LIMITS = Object.freeze({
  TITLE_MAX: 200,
  CONTENT_MAX: 100_000,
});

/**
 * Knowledge document DTO (contract §7.7), as the API returns it. `scope` is
 * derived from `projectId` (contract §6): `global` when it is null,
 * `project` otherwise; the two must agree. `content` is Markdown source
 * text, sanitized only when rendered. `archivedAt` is null while active.
 */
export const knowledgeDocumentSchema = z
  .strictObject({
    id: idSchema,
    projectId: idSchema.nullable(),
    scope: knowledgeScopeSchema,
    title: z.string().min(1).max(KNOWLEDGE_LIMITS.TITLE_MAX),
    category: knowledgeCategorySchema,
    content: z.string().min(1).max(KNOWLEDGE_LIMITS.CONTENT_MAX),
    tags: stringArraySchema,
    createdAt: dateTimeSchema,
    updatedAt: dateTimeSchema,
    archivedAt: dateTimeSchema.nullable(),
  })
  .refine((document) => document.scope === deriveKnowledgeScope(document.projectId), {
    message: 'scope must match projectId: global when projectId is null, project otherwise',
    path: ['scope'],
  });

/**
 * Editable fields (contract §7.7, §9): not `id`, `scope` or the timestamps.
 * `scope` is never accepted from the client: it follows `projectId`. The
 * strict objects below reject it like any unknown field. `projectId` is a
 * reference: the service checks that the project exists, belongs to the
 * actor and is active.
 */
const editableKnowledgeShape = {
  projectId: idSchema.nullable(),
  title: requiredTextInputSchema(KNOWLEDGE_LIMITS.TITLE_MAX),
  category: knowledgeCategorySchema,
  content: requiredTextInputSchema(KNOWLEDGE_LIMITS.CONTENT_MAX),
  tags: stringArrayInputSchema,
};

/**
 * `POST /knowledge` body: `title`, `category` and `content` required;
 * `projectId` null or omitted makes a global document.
 */
export const createKnowledgeDocumentInputSchema = z.strictObject({
  projectId: editableKnowledgeShape.projectId.default(null),
  title: editableKnowledgeShape.title,
  category: editableKnowledgeShape.category,
  content: editableKnowledgeShape.content,
  tags: editableKnowledgeShape.tags.default([]),
});

/**
 * `PATCH /knowledge/:documentId` body: a partial create payload with at
 * least one field (contract §9). Omitted fields stay unchanged; `tags`
 * replaces as a whole. Changing `projectId` moves the document between
 * scopes.
 */
export const updateKnowledgeDocumentInputSchema = z
  .strictObject(editableKnowledgeShape)
  .partial()
  .refine((input) => Object.keys(input).length > 0, {
    message: 'At least one editable field is required',
  });

export const KNOWLEDGE_SORT_FIELDS = Object.freeze(['title', 'createdAt', 'updatedAt']);

/**
 * `GET /knowledge` query (contract §8.7, G-03, G-06, G-09, G-17). Filters
 * combine with AND. `projectId=null` selects global documents; omitted
 * means all of the actor's documents. Archived documents are never listed (G-06).
 */
export const listKnowledgeDocumentsQuerySchema = z.strictObject({
  ...paginationQueryShape,
  projectId: queryNullableIdSchema.optional(),
  category: knowledgeCategorySchema.optional(),
  q: querySearchTextSchema,
  ...sortQueryShape(KNOWLEDGE_SORT_FIELDS),
});

/** Path params of `/knowledge/:documentId` routes. */
export const knowledgeDocumentIdParamsSchema = z.strictObject({ documentId: idSchema });

/** `{ data: Knowledge }`: create, get, update and archive. */
export const knowledgeDocumentResponseSchema = successResponseSchema(knowledgeDocumentSchema);

/** `{ data: Knowledge[], meta }`: `GET /knowledge`. */
export const knowledgeDocumentListResponseSchema = listResponseSchema(knowledgeDocumentSchema);
