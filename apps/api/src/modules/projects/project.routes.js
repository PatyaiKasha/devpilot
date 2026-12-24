import {
  buildPaginationMeta,
  createProjectInputSchema,
  errorResponseSchema,
  listProjectFoldersQuerySchema,
  listProjectsQuerySchema,
  projectFolderListingResponseSchema,
  projectIdParamsSchema,
  projectListResponseSchema,
  projectResponseSchema,
  updateProjectInputSchema,
} from '@devpilot/contracts';

import { listProjectFolders, resolveProjectPath } from '../../common/project-path.js';
import { getActor } from '../../plugins/auth-plugin.js';

import { createProjectRepository } from './project.repository.js';
import { createProjectService } from './project.service.js';

const TAGS = ['Projects'];

/** Error responses a route can send, documented and checked like successes. */
function errors(...statuses) {
  return Object.fromEntries([401, 500, ...statuses].map((status) => [status, errorResponseSchema]));
}

/**
 * The Projects endpoints (contract §8.1). Handlers only parse, call the
 * service with the actor and shape the envelope (architecture §5.1).
 *
 * @param {import('fastify').FastifyInstance} app
 * @param {{ service?: ReturnType<typeof createProjectService>, projectRoots?: readonly string[] }} [options]
 *   `projectRoots`: the folders `localPath` may be in; none by default.
 */
export default async function projectRoutes(app, { service, projectRoots = [] } = {}) {
  const projects =
    service ??
    createProjectService({
      repository: createProjectRepository(app.db),
      resolvePath: (localPath) => resolveProjectPath(localPath, projectRoots),
      listFolders: (folderPath) => listProjectFolders(folderPath, projectRoots),
    });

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

  app.get(
    '/project-folders',
    {
      schema: {
        tags: TAGS,
        summary: 'List folders to choose a local folder from',
        description:
          'Names of subfolders inside the folders that the server allows; without `path`, those folders themselves. ' +
          'Files, hidden folders and symbolic links are left out. A `path` that cannot be listed: `422 INVALID_PROJECT_PATH`.',
        querystring: listProjectFoldersQuerySchema,
        response: { 200: projectFolderListingResponseSchema, ...errors(400, 422) },
      },
    },
    async (request) => ({ data: await projects.listProjectFolders(request.query.path) }),
  );

  app.post(
    '/projects',
    {
      schema: {
        tags: TAGS,
        summary: 'Create a project',
        description: 'A `localPath` that is not a Git working tree in an allowed folder: `422 INVALID_PROJECT_PATH`.',
        body: createProjectInputSchema,
        response: { 201: projectResponseSchema, ...errors(400, 422) },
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
        description: 'Partial update of editable fields. An archived project returns `409 ALREADY_ARCHIVED`, and a `localPath` that cannot be used `422 INVALID_PROJECT_PATH`.',
        params: projectIdParamsSchema,
        body: updateProjectInputSchema,
        response: { 200: projectResponseSchema, ...errors(400, 404, 409, 422) },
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
