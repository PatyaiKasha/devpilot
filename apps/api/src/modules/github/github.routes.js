import { errorResponseSchema, projectGitHubResponseSchema, projectIdParamsSchema } from '@devpilot/contracts';

import { getActor } from '../../plugins/auth-plugin.js';
import { createProjectRepository } from '../projects/project.repository.js';

import { createGitHubClient } from './github.client.js';
import { createGitHubService } from './github.service.js';

/**
 * GitHub data of a project (contract §7.10, §8.1).
 *
 * @param {import('fastify').FastifyInstance} app
 * @param {{ gitHubClient?: ReturnType<typeof createGitHubClient> }} [options]
 */
export default async function gitHubRoutes(app, { gitHubClient = createGitHubClient() } = {}) {
  const github = createGitHubService({ projects: createProjectRepository(app.db), client: gitHubClient });

  app.get(
    '/projects/:projectId/github',
    {
      schema: {
        tags: ['Projects'],
        summary: 'Get the pull requests, issues and commits of a project from GitHub',
        description:
          'Read from GitHub on request and kept for up to a minute; never stored. ' +
          'Without an address on github.com: `422 GITHUB_REPOSITORY_REQUIRED`. A list that GitHub does not give is null.',
        params: projectIdParamsSchema,
        response: {
          200: projectGitHubResponseSchema,
          ...Object.fromEntries([400, 401, 404, 422, 500, 502, 503].map((status) => [status, errorResponseSchema])),
        },
      },
    },
    async (request) => ({ data: await github.getProjectGitHub(getActor(request), request.params.projectId) }),
  );
}
