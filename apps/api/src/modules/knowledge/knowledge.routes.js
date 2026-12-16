import {
  buildPaginationMeta,
  createKnowledgeDocumentInputSchema,
  errorResponseSchema,
  knowledgeDocumentIdParamsSchema,
  knowledgeDocumentListResponseSchema,
  knowledgeDocumentResponseSchema,
  listKnowledgeDocumentsQuerySchema,
  updateKnowledgeDocumentInputSchema,
} from '@devpilot/contracts';

import { getActor } from '../../plugins/auth-plugin.js';

import { createKnowledgeRepository } from './knowledge.repository.js';
import { createKnowledgeService } from './knowledge.service.js';

const TAGS = ['Knowledge'];

/** Error responses a route can send, documented and checked like successes. */
function errors(...statuses) {
  return Object.fromEntries([401, 500, ...statuses].map((status) => [status, errorResponseSchema]));
}

/**
 * The five Knowledge endpoints (contract §8.7). Handlers only parse, call
 * the service with the actor and shape the envelope (architecture §5.1).
 *
 * @param {import('fastify').FastifyInstance} app
 * @param {{ service?: ReturnType<typeof createKnowledgeService> }} [options]
 */
export default async function knowledgeRoutes(app, { service } = {}) {
  const knowledge = service ?? createKnowledgeService({ repository: createKnowledgeRepository(app.db) });

  app.get(
    '/knowledge',
    {
      schema: {
        tags: TAGS,
        summary: 'List knowledge documents',
        description:
          'Non-archived documents only. Without `projectId`: every project and the global documents; ' +
          '`projectId=null`: global documents only; an unknown project answers `404 PROJECT_NOT_FOUND`. ' +
          '`q` matches title or content.',
        querystring: listKnowledgeDocumentsQuerySchema,
        response: { 200: knowledgeDocumentListResponseSchema, ...errors(400, 404) },
      },
    },
    async (request) => {
      const { query } = request;
      const { items, totalItems } = await knowledge.listDocuments(getActor(request), query);
      return { data: items, meta: buildPaginationMeta({ page: query.page, pageSize: query.pageSize, totalItems }) };
    },
  );

  app.post(
    '/knowledge',
    {
      schema: {
        tags: TAGS,
        summary: 'Create a knowledge document',
        description:
          'Global without `projectId`; `scope` is derived, never sent. The project must exist ' +
          '(`404 PROJECT_NOT_FOUND`) and be active (`422 PROJECT_ARCHIVED`).',
        body: createKnowledgeDocumentInputSchema,
        response: { 201: knowledgeDocumentResponseSchema, ...errors(400, 404, 422) },
      },
    },
    async (request, reply) => {
      const document = await knowledge.createDocument(getActor(request), request.body);
      return reply.code(201).send({ data: document });
    },
  );

  app.get(
    '/knowledge/:documentId',
    {
      schema: {
        tags: TAGS,
        summary: 'Get a knowledge document',
        description: 'Archived documents are returned too (G-06).',
        params: knowledgeDocumentIdParamsSchema,
        response: { 200: knowledgeDocumentResponseSchema, ...errors(400, 404) },
      },
    },
    async (request) => ({
      data: await knowledge.getDocumentById(getActor(request), request.params.documentId),
    }),
  );

  app.patch(
    '/knowledge/:documentId',
    {
      schema: {
        tags: TAGS,
        summary: 'Update a knowledge document',
        description:
          'Partial update of editable fields; `tags` is replaced as a whole. An archived document answers ' +
          '`409 ALREADY_ARCHIVED`. A new `projectId` must reference an active project.',
        params: knowledgeDocumentIdParamsSchema,
        body: updateKnowledgeDocumentInputSchema,
        response: { 200: knowledgeDocumentResponseSchema, ...errors(400, 404, 409, 422) },
      },
    },
    async (request) => ({
      data: await knowledge.updateDocument(getActor(request), request.params.documentId, request.body),
    }),
  );

  app.post(
    '/knowledge/:documentId/archive',
    {
      schema: {
        tags: TAGS,
        summary: 'Archive a knowledge document',
        description: 'No delete and no restore in v1 (contract §8.7, G-06). Already archived: `409 ALREADY_ARCHIVED`.',
        params: knowledgeDocumentIdParamsSchema,
        response: { 200: knowledgeDocumentResponseSchema, ...errors(400, 404, 409) },
      },
    },
    async (request) => ({
      data: await knowledge.archiveDocument(getActor(request), request.params.documentId),
    }),
  );
}
