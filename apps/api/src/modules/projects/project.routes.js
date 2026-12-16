import {
  buildPaginationMeta,
  createProjectInputSchema,
  errorResponseSchema,
  listProjectsQuerySchema,
  projectIdParamsSchema,
  projectListResponseSchema,
  projectResponseSchema,
  updateProjectInputSchema,
} from '@devpilot/contracts';

import { getActor } from '../../plugins/auth-plugin.js';

import { createProjectRepository } from './project.repository.js';
import { createProjectService } from './project.service.js';

const TAGS = ['Projects'];

/** Error responses a route can send, documented and checked like successes. */
function errors(...statuses) {
  return Object.fromEntries([401, 500, ...statuses].map((status) => [status, errorResponseSchema]));
}

/**
 * The six Projects endpoints (contract §8.1). Handlers only parse, call the
 * service with the actor and shape the envelope (architecture §5.1).
 *
 * @param {import('fastify').FastifyInstance} app
 * @param {{ service?: ReturnType<typeof createProjectService> }} [options]
 */
export default async function projectRoutes(app, { service } = {}) {
  const projects = service ?? createProjectService({ repository: createProjectRepository(app.db) });

  app.get(
    '/projects',
    {
      schema: {
        tags: TAGS,
        summary: 'List projects',
        description: 'Active projects by default (`status=active`); `q` matches name or description.',
        querystring: listProjectsQuerySchema,
        response: { 200: projectListResponseSchema, ...errors(400) },
      },
    },
    async (request) => {
      const { query } = request;
      const { items, totalItems } = await projects.listProjects(getActor(request), query);
      return { data: items, meta: buildPaginationMeta({ page: query.page, pageSize: query.pageSize, totalItems }) };
    },
  );

  app.post(
    '/projects',
    {
      schema: {
        tags: TAGS,
        summary: 'Create a project',
        body: createProjectInputSchema,
        response: { 201: projectResponseSchema, ...errors(400) },
      },
    },
    async (request, reply) => {
      const project = await projects.createProject(getActor(request), request.body);
      return reply.code(201).send({ data: project });
    },
  );

  app.get(
    '/projects/:projectId',
    {
      schema: {
        tags: TAGS,
        summary: 'Get a project',
        params: projectIdParamsSchema,
        response: { 200: projectResponseSchema, ...errors(400, 404) },
      },
    },
    async (request) => ({
      data: await projects.getProjectById(getActor(request), request.params.projectId),
    }),
  );

  app.patch(
    '/projects/:projectId',
    {
      schema: {
        tags: TAGS,
        summary: 'Update a project',
        description: 'Partial update of editable fields. An archived project returns `409 ALREADY_ARCHIVED`.',
        params: projectIdParamsSchema,
        body: updateProjectInputSchema,
        response: { 200: projectResponseSchema, ...errors(400, 404, 409) },
      },
    },
    async (request) => ({
      data: await projects.updateProject(getActor(request), request.params.projectId, request.body),
    }),
  );

  app.post(
    '/projects/:projectId/archive',
    {
      schema: {
        tags: TAGS,
        summary: 'Archive a project',
        description: 'Related tasks and documents stay as they are. Already archived: `409 ALREADY_ARCHIVED`.',
        params: projectIdParamsSchema,
        response: { 200: projectResponseSchema, ...errors(400, 404, 409) },
      },
    },
    async (request) => ({
      data: await projects.archiveProject(getActor(request), request.params.projectId),
    }),
  );

  app.post(
    '/projects/:projectId/restore',
    {
      schema: {
        tags: TAGS,
        summary: 'Restore an archived project',
        description: 'Not archived: `409 NOT_ARCHIVED`.',
        params: projectIdParamsSchema,
        response: { 200: projectResponseSchema, ...errors(400, 404, 409) },
      },
    },
    async (request) => ({
      data: await projects.restoreProject(getActor(request), request.params.projectId),
    }),
  );
}
