import {
  aiModelIdParamsSchema,
  aiModelListResponseSchema,
  aiModelResponseSchema,
  buildPaginationMeta,
  createAiModelInputSchema,
  errorResponseSchema,
  listAiModelsQuerySchema,
  updateAiModelInputSchema,
} from '@devpilot/contracts';

import { getActor } from '../../plugins/auth-plugin.js';

import { createAiModelRepository } from './ai-model.repository.js';
import { createAiModelService } from './ai-model.service.js';

const TAGS = ['AI Models'];

/** Error responses a route can send, documented and checked like successes. */
function errors(...statuses) {
  return Object.fromEntries([401, 500, ...statuses].map((status) => [status, errorResponseSchema]));
}

const METADATA_NOTE =
  'Prices, capabilities and context window are user-maintained metadata, not live or verified data; ' +
  'a null price means unknown. Setting `isPreferred: true` clears the previous preferred model in the same transaction.';

/**
 * The four AI Models endpoints (contract §8.5): catalog metadata, not
 * provider inference. No delete in v1.
 *
 * @param {import('fastify').FastifyInstance} app
 * @param {{ service?: ReturnType<typeof createAiModelService> }} [options]
 */
export default async function aiModelRoutes(app, { service } = {}) {
  const models = service ?? createAiModelService({ repository: createAiModelRepository(app.db) });

  app.get(
    '/ai-models',
    {
      schema: {
        tags: TAGS,
        summary: 'List AI models',
        description:
          '`q` matches name or model key; `providerId` and `isPreferred` filter. Filters combine with AND. ' +
          'An unknown `providerId` answers `404 PROVIDER_NOT_FOUND`.',
        querystring: listAiModelsQuerySchema,
        response: { 200: aiModelListResponseSchema, ...errors(400, 404) },
      },
    },
    async (request) => {
      const { query } = request;
      const { items, totalItems } = await models.listAiModels(getActor(request), query);
      return { data: items, meta: buildPaginationMeta({ page: query.page, pageSize: query.pageSize, totalItems }) };
    },
  );

  app.post(
    '/ai-models',
    {
      schema: {
        tags: TAGS,
        summary: 'Add an AI model to the catalog',
        description: `The provider must exist (\`404 PROVIDER_NOT_FOUND\`). ${METADATA_NOTE}`,
        body: createAiModelInputSchema,
        response: { 201: aiModelResponseSchema, ...errors(400, 404) },
      },
    },
    async (request, reply) => {
      const model = await models.createAiModel(getActor(request), request.body);
      return reply.code(201).send({ data: model });
    },
  );

  app.get(
    '/ai-models/:modelId',
    {
      schema: {
        tags: TAGS,
        summary: 'Get an AI model',
        params: aiModelIdParamsSchema,
        response: { 200: aiModelResponseSchema, ...errors(400, 404) },
      },
    },
    async (request) => ({
      data: await models.getAiModelById(getActor(request), request.params.modelId),
    }),
  );

  app.patch(
    '/ai-models/:modelId',
    {
      schema: {
        tags: TAGS,
        summary: 'Update an AI model',
        description: `Partial update of editable fields. A changed \`providerId\` must exist (\`404 PROVIDER_NOT_FOUND\`). ${METADATA_NOTE}`,
        params: aiModelIdParamsSchema,
        body: updateAiModelInputSchema,
        response: { 200: aiModelResponseSchema, ...errors(400, 404) },
      },
    },
    async (request) => ({
      data: await models.updateAiModel(getActor(request), request.params.modelId, request.body),
    }),
  );
}
