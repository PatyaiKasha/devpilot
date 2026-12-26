import { errorResponseSchema, jiraImportQuerySchema, jiraImportResponseSchema } from '@devpilot/contracts';

import { getActor } from '../../plugins/auth-plugin.js';
import { createTaskRepository } from '../tasks/task.repository.js';

import { createJiraClient } from './jira.client.js';
import { createJiraService } from './jira.service.js';

/**
 * Reads a Jira issue for the form of a new task (contract §7.11, §8.2).
 *
 * @param {import('fastify').FastifyInstance} app
 * @param {{ jiraClient?: ReturnType<typeof createJiraClient> }} [options]
 */
export default async function jiraRoutes(app, { jiraClient = createJiraClient({}) } = {}) {
  const jira = createJiraService({ tasks: createTaskRepository(app.db), client: jiraClient });

  app.get(
    '/tasks/jira-import',
    {
      schema: {
        tags: ['Tasks'],
        summary: 'Read a Jira issue for a new task',
        description:
          'Read from Jira on request; nothing is stored. `issue` is a key or a link to an issue of the configured site; ' +
          'anything else answers `422 INVALID_JIRA_ISSUE`. Without the settings: `422 JIRA_NOT_CONFIGURED`, with their names in `details`.',
        querystring: jiraImportQuerySchema,
        response: {
          200: jiraImportResponseSchema,
          ...Object.fromEntries([400, 401, 404, 422, 500, 502, 503].map((status) => [status, errorResponseSchema])),
        },
      },
    },
    async (request) => ({ data: await jira.readIssue(getActor(request), request.query.issue) }),
  );
}
