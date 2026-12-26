import {
  buildPaginationMeta,
  createTaskInputSchema,
  errorResponseSchema,
  listTasksQuerySchema,
  noContentResponseSchema,
  taskIdParamsSchema,
  taskListResponseSchema,
  taskResponseSchema,
  updateTaskInputSchema,
  updateTaskStatusInputSchema,
} from '@devpilot/contracts';

import { getActor } from '../../plugins/auth-plugin.js';

import { createTaskRepository } from './task.repository.js';
import { createTaskService } from './task.service.js';

const TAGS = ['Tasks'];

/** Error responses a route can send, documented and checked like successes. */
function errors(...statuses) {
  return Object.fromEntries([401, 500, ...statuses].map((status) => [status, errorResponseSchema]));
}

/**
 * The Tasks endpoints (contract §8.2). Handlers only parse, call the
 * service with the actor and shape the envelope (architecture §5.1).
 *
 * @param {import('fastify').FastifyInstance} app
 * @param {{ service?: ReturnType<typeof createTaskService> }} [options]
 */
export default async function taskRoutes(app, { service } = {}) {
  const tasks = service ?? createTaskService({ repository: createTaskRepository(app.db) });

  app.get(
    '/tasks',
    {
      schema: {
        tags: TAGS,
        summary: 'List tasks',
        description:
          'Non-archived tasks only. Without `projectId`: every project and the global tasks; `projectId=null`: global tasks only; ' +
          'an unknown project answers `404 PROJECT_NOT_FOUND`. `q` matches title or description; `dueBefore`/`dueAfter` are inclusive. ' +
          '`sortBy=priority` orders by rank (`low` < `medium` < `high` < `urgent`); tasks without a due date sort last.',
        querystring: listTasksQuerySchema,
        response: { 200: taskListResponseSchema, ...errors(400, 404) },
      },
    },
    async (request) => {
      const { query } = request;
      const { items, totalItems } = await tasks.listTasks(getActor(request), query);
      return { data: items, meta: buildPaginationMeta({ page: query.page, pageSize: query.pageSize, totalItems }) };
    },
  );

  app.post(
    '/tasks',
    {
      schema: {
        tags: TAGS,
        summary: 'Create a task',
        description:
          'Starts as `todo`, appended to its project (or to the global tasks). The project must exist ' +
          '(`404 PROJECT_NOT_FOUND`) and be active (`422 PROJECT_ARCHIVED`).',
        body: createTaskInputSchema,
        response: { 201: taskResponseSchema, ...errors(400, 404, 422) },
      },
    },
    async (request, reply) => {
      const task = await tasks.createTask(getActor(request), request.body);
      return reply.code(201).send({ data: task });
    },
  );

  app.get(
    '/tasks/:taskId',
    {
      schema: {
        tags: TAGS,
        summary: 'Get a task',
        description: 'Archived tasks are returned too (G-06).',
        params: taskIdParamsSchema,
        response: { 200: taskResponseSchema, ...errors(400, 404) },
      },
    },
    async (request) => ({
      data: await tasks.getTaskById(getActor(request), request.params.taskId),
    }),
  );

  app.patch(
    '/tasks/:taskId',
    {
      schema: {
        tags: TAGS,
        summary: 'Update a task',
        description:
          'Partial update of editable fields; `status` changes through `PATCH /tasks/{taskId}/status`. ' +
          'An archived task answers `409 ALREADY_ARCHIVED`. A new `projectId` must reference an active project.',
        params: taskIdParamsSchema,
        body: updateTaskInputSchema,
        response: { 200: taskResponseSchema, ...errors(400, 404, 409, 422) },
      },
    },
    async (request) => ({
      data: await tasks.updateTask(getActor(request), request.params.taskId, request.body),
    }),
  );

  app.patch(
    '/tasks/:taskId/status',
    {
      schema: {
        tags: TAGS,
        summary: 'Change the status of a task',
        description: 'Every status can follow every other. An archived task answers `409 ALREADY_ARCHIVED`.',
        params: taskIdParamsSchema,
        body: updateTaskStatusInputSchema,
        response: { 200: taskResponseSchema, ...errors(400, 404, 409) },
      },
    },
    async (request) => ({
      data: await tasks.changeTaskStatus(getActor(request), request.params.taskId, request.body.status),
    }),
  );

  app.post(
    '/tasks/:taskId/archive',
    {
      schema: {
        tags: TAGS,
        summary: 'Archive a task',
        description: 'No restore in v1 (G-06). Already archived: `409 ALREADY_ARCHIVED`.',
        params: taskIdParamsSchema,
        response: { 200: taskResponseSchema, ...errors(400, 404, 409) },
      },
    },
    async (request) => ({
      data: await tasks.archiveTask(getActor(request), request.params.taskId),
    }),
  );

  app.delete(
    '/tasks/:taskId',
    {
      schema: {
        tags: TAGS,
        summary: 'Delete a task',
        description:
          'Permanent; archived tasks can be deleted too. Executions of the task stay, with `taskId: null`. ' +
          'While one of them is `queued`, `starting` or `running`: `409 TASK_IN_USE`.',
        params: taskIdParamsSchema,
        response: { 204: noContentResponseSchema, ...errors(400, 404, 409) },
      },
    },
    async (request, reply) => {
      await tasks.deleteTask(getActor(request), request.params.taskId);
      return reply.code(204).send();
    },
  );
}
