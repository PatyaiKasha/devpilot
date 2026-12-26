import { ERROR_CODES } from '@devpilot/contracts';

import { ApiError } from '../common/errors/api-error.js';
import agentProfileRoutes from '../modules/agent-profiles/agent-profile.routes.js';
import aiModelRoutes from '../modules/ai-models/ai-model.routes.js';
import aiProviderRoutes from '../modules/ai-providers/ai-provider.routes.js';
import aiToolRoutes from '../modules/ai-tools/ai-tool.routes.js';
import executionRoutes from '../modules/executions/execution.routes.js';
import gitHubRoutes from '../modules/github/github.routes.js';
import jiraRoutes from '../modules/jira/jira.routes.js';
import knowledgeRoutes from '../modules/knowledge/knowledge.routes.js';
import projectRoutes from '../modules/projects/project.routes.js';
import overviewRoutes from '../modules/overview/overview.routes.js';
import searchRoutes from '../modules/search/search.routes.js';
import taskRoutes from '../modules/tasks/task.routes.js';
import authPlugin from '../plugins/auth-plugin.js';
import rateLimitPlugin from '../plugins/rate-limit-plugin.js';
import { requireResponseSchema } from '../plugins/zod-plugin.js';

export const API_PREFIX = '/api/v1';

/** Route modules of the business API (projects, tasks, …), added as their slices land. */
export const API_MODULES = Object.freeze([projectRoutes, gitHubRoutes, taskRoutes, jiraRoutes, overviewRoutes, aiToolRoutes, aiProviderRoutes, aiModelRoutes, knowledgeRoutes, agentProfileRoutes, executionRoutes, searchRoutes]);

/**
 * Registers the versioned business API under `/api/v1` (contract §3).
 * Every route here, and every unknown path under the prefix, is rate limited
 * (`429 RATE_LIMITED`) and then authenticated: no actor → `401 UNAUTHORIZED` (contract §11).
 * Every route must declare Zod request and response schemas (contract §13);
 * one without `schema.response` stops the app at startup.
 *
 * @param {import('fastify').FastifyInstance} app
 * @param {{
 *   authAdapter: import('../auth/auth-adapter.js').AuthAdapter,
 *   rateLimit: { max: number, searchMax: number },
 *   projectRoots?: readonly string[],
 *   gitHubClient?: ReturnType<typeof import('../modules/github/github.client.js').createGitHubClient>,
 *   jiraClient?: ReturnType<typeof import('../modules/jira/jira.client.js').createJiraClient>,
 *   modules?: ReadonlyArray<import('fastify').FastifyPluginAsync>,
 * }} options
 */
export default async function apiV1Routes(app, { authAdapter, rateLimit, projectRoots, gitHubClient, jiraClient, modules = API_MODULES }) {
  app.addHook('onRoute', requireResponseSchema);
  await app.register(rateLimitPlugin, rateLimit);
  await app.register(authPlugin, { adapter: authAdapter });

  for (const routeModule of modules) {
    await app.register(routeModule, { projectRoots, gitHubClient, jiraClient });
  }

  app.setNotFoundHandler(() => {
    throw new ApiError(ERROR_CODES.RESOURCE_NOT_FOUND, 'The requested resource does not exist.');
  });
}
