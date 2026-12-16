import {
  aiToolIdParamsSchema,
  aiToolListResponseSchema,
  aiToolResponseSchema,
  buildPaginationMeta,
  createAiToolInputSchema,
  errorResponseSchema,
  listAiToolsQuerySchema,
  updateAiToolInputSchema,
} from '@devpilot/contracts';

import { getActor } from '../../plugins/auth-plugin.js';

import { createAiToolRepository } from './ai-tool.repository.js';
import { createAiToolService } from './ai-tool.service.js';

const TAGS = ['AI Tools'];

/** Error responses a route can send, documented and checked like successes. */
function errors(...statuses) {
  return Object.fromEntries([401, 500, ...statuses].map((status) => [status, errorResponseSchema]));
}

/**
 * The four AI Tools endpoints (contract §8.3). A tool is a registry entry:
 * `isEnabled` is a preference, not a connection state. No delete in v1.
 *
 * @param {import('fastify').FastifyInstance} app
 * @param {{ service?: ReturnType<typeof createAiToolService> }} [options]
 */
export default async function aiToolRoutes(app, { service } = {}) {
  const tools = service ?? createAiToolService({ repository: createAiToolRepository(app.db) });

  app.get(
    '/ai-tools',
    {
      schema: {
        tags: TAGS,
        summary: 'List AI tools',
        description: '`q` matches name or description; `category` and `isEnabled` filter. Filters combine with AND.',
        querystring: listAiToolsQuerySchema,
        response: { 200: aiToolListResponseSchema, ...errors(400) },
      },
    },
    async (request) => {
      const { query } = request;
      const { items, totalItems } = await tools.listAiTools(getActor(request), query);
      return { data: items, meta: buildPaginationMeta({ page: query.page, pageSize: query.pageSize, totalItems }) };
    },
  );

  app.post(
    '/ai-tools',
    {
      schema: {
        tags: TAGS,
        summary: 'Add an AI tool to the registry',
        body: createAiToolInputSchema,
        response: { 201: aiToolResponseSchema, ...errors(400) },
      },
    },
    async (request, reply) => {
      const tool = await tools.createAiTool(getActor(request), request.body);
      return reply.code(201).send({ data: tool });
    },
  );

  app.get(
    '/ai-tools/:toolId',
    {
      schema: {
        tags: TAGS,
        summary: 'Get an AI tool',
        params: aiToolIdParamsSchema,
        response: { 200: aiToolResponseSchema, ...errors(400, 404) },
      },
    },
    async (request) => ({
      data: await tools.getAiToolById(getActor(request), request.params.toolId),
    }),
  );

  app.patch(
    '/ai-tools/:toolId',
    {
      schema: {
        tags: TAGS,
        summary: 'Update an AI tool',
        description: 'Partial update of editable fields, including `isEnabled`.',
        params: aiToolIdParamsSchema,
        body: updateAiToolInputSchema,
        response: { 200: aiToolResponseSchema, ...errors(400, 404) },
      },
    },
    async (request) => ({
      data: await tools.updateAiTool(getActor(request), request.params.toolId, request.body),
    }),
  );
}
