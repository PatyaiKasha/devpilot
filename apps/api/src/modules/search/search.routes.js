import { buildPaginationMeta, errorResponseSchema, searchQuerySchema, searchResponseSchema } from '@devpilot/contracts';

import { getActor } from '../../plugins/auth-plugin.js';
import { SEARCH_RATE_LIMIT } from '../../plugins/rate-limit-plugin.js';

import { createSearchRepository } from './search.repository.js';
import { createSearchService } from './search.service.js';

/**
 * `GET /search` (contract §8.9). The handler only parses, calls the service
 * with the actor and shapes the envelope (architecture §5.1).
 *
 * @param {import('fastify').FastifyInstance} app
 * @param {{ service?: ReturnType<typeof createSearchService> }} [options]
 */
export default async function searchRoutes(app, { service } = {}) {
  const search = service ?? createSearchService({ repository: createSearchRepository(app.db) });

  app.get(
    '/search',
    {
      config: SEARCH_RATE_LIMIT,
      schema: {
        tags: ['Search'],
        summary: 'Search the workspace',
        description:
          'Searches projects (name, description), tasks (title, description), knowledge documents (title, content), ' +
          'AI tools (name, description), AI models (name, model key) and agent profiles (name, role, description; ' +
          'never instructions). Every word of `q` must match the start of a word, case-insensitively. Results are ' +
          'ordered by relevance (title matches first), then `updatedAt` descending (G-14). Archived projects, tasks ' +
          'and documents are left out; disabled tools, models and profiles are included (G-21). `excerpt` is at most ' +
          '200 characters of plain text: the description, or the start of a document.',
        querystring: searchQuerySchema,
        response: {
          200: searchResponseSchema,
          ...Object.fromEntries([400, 401, 500].map((status) => [status, errorResponseSchema])),
        },
      },
    },
    async (request) => {
      const { query } = request;
      const { items, totalItems } = await search.search(getActor(request), query);
      return { data: items, meta: buildPaginationMeta({ page: query.page, pageSize: query.pageSize, totalItems }) };
    },
  );
}
