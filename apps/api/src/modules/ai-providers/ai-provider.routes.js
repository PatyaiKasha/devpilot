import {
  aiProviderIdParamsSchema,
  aiProviderListResponseSchema,
  aiProviderResponseSchema,
  buildPaginationMeta,
  createAiProviderInputSchema,
  errorResponseSchema,
  listAiProvidersQuerySchema,
  updateAiProviderInputSchema,
} from '@devpilot/contracts';

import { getActor } from '../../plugins/auth-plugin.js';

import { createAiProviderRepository } from './ai-provider.repository.js';
import { createAiProviderService } from './ai-provider.service.js';

const TAGS = ['AI Providers'];

/** Error responses a route can send, documented and checked like successes. */
function errors(...statuses) {
  return Object.fromEntries([401, 500, ...statuses].map((status) => [status, errorResponseSchema]));
}

/**
 * The three AI Providers endpoints (contract §8.4): catalog management, not
 * provider integration. No detail endpoint and no delete in v1.
 *
 * @param {import('fastify').FastifyInstance} app
 * @param {{ service?: ReturnType<typeof createAiProviderService> }} [options]
 */
export default async function aiProviderRoutes(app, { service } = {}) {
  const providers = service ?? createAiProviderService({ repository: createAiProviderRepository(app.db) });

  app.get(
    '/ai-providers',
    {
      schema: {
        tags: TAGS,
        summary: 'List AI providers',
        description: '`q` matches the name.',
        querystring: listAiProvidersQuerySchema,
        response: { 200: aiProviderListResponseSchema, ...errors(400) },
      },
    },
    async (request) => {
      const { query } = request;
      const { items, totalItems } = await providers.listAiProviders(getActor(request), query);
      return { data: items, meta: buildPaginationMeta({ page: query.page, pageSize: query.pageSize, totalItems }) };
    },
  );

  app.post(
    '/ai-providers',
    {
      schema: {
        tags: TAGS,
        summary: 'Add an AI provider to the catalog',
        body: createAiProviderInputSchema,
        response: { 201: aiProviderResponseSchema, ...errors(400) },
      },
    },
    async (request, reply) => {
      const provider = await providers.createAiProvider(getActor(request), request.body);
      return reply.code(201).send({ data: provider });
    },
  );

  app.patch(
    '/ai-providers/:providerId',
    {
      schema: {
        tags: TAGS,
        summary: 'Update an AI provider',
        description: 'Partial update of editable fields.',
        params: aiProviderIdParamsSchema,
        body: updateAiProviderInputSchema,
        response: { 200: aiProviderResponseSchema, ...errors(400, 404) },
      },
    },
    async (request) => ({
      data: await providers.updateAiProvider(getActor(request), request.params.providerId, request.body),
    }),
  );
}
