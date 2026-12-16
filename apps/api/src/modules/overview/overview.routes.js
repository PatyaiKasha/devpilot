import { errorResponseSchema, overviewQuerySchema, overviewResponseSchema } from '@devpilot/contracts';

import { getActor } from '../../plugins/auth-plugin.js';

import { createOverviewRepository } from './overview.repository.js';
import { createOverviewService } from './overview.service.js';

/**
 * `GET /overview` (contract §8.8). The handler only parses, calls the
 * service with the actor and shapes the envelope (architecture §5.1).
 *
 * @param {import('fastify').FastifyInstance} app
 * @param {{ service?: ReturnType<typeof createOverviewService> }} [options]
 */
export default async function overviewRoutes(app, { service } = {}) {
  const overview = service ?? createOverviewService({ repository: createOverviewRepository(app.db) });

  app.get(
    '/overview',
    {
      schema: {
        tags: ['Overview'],
        summary: 'Get the workspace overview',
        description:
          'Metrics, task counts by status (all five, in enum order), recent projects and tasks, and focus tasks, ' +
          'from persisted records only. Archived projects and tasks are excluded everywhere. Recent lists are ordered ' +
          'by `updatedAt` descending. `myFocusTasks`: open tasks (`todo`, `in_progress`, `in_review`), overdue first ' +
          '(due before today, UTC), then priority `urgent` → `low`, then due date ascending (none last), then ' +
          '`updatedAt` descending; at most `recentTasksLimit` items.',
        querystring: overviewQuerySchema,
        response: {
          200: overviewResponseSchema,
          ...Object.fromEntries([400, 401, 500].map((status) => [status, errorResponseSchema])),
        },
      },
    },
    async (request) => ({ data: await overview.getOverview(getActor(request), request.query) }),
  );
}
