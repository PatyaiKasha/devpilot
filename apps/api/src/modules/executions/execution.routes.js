import {
  buildPaginationMeta,
  commitExecutionInputSchema,
  createExecutionInputSchema,
  errorResponseSchema,
  executionDiffResponseSchema,
  executionEventsResponseSchema,
  executionIdParamsSchema,
  executionListResponseSchema,
  executionResponseSchema,
  executionWorkerResponseSchema,
  listExecutionEventsQuerySchema,
  listExecutionsQuerySchema,
} from '@devpilot/contracts';

import { getActor } from '../../plugins/auth-plugin.js';

import { createExecutionRepository } from './execution.repository.js';
import { createExecutionService } from './execution.service.js';

const TAGS = ['Agent Executions'];

/** Error responses a route can send, documented and checked like successes. */
function errors(...statuses) {
  return Object.fromEntries([401, 500, ...statuses].map((status) => [status, errorResponseSchema]));
}

const QUEUE_NOTE =
  'The API only keeps the queue: a separate worker process runs the executions, oldest first, one at a time. While ' +
  'it is not running, they stay `queued`. One created more than 24 hours ago is not started and becomes `failed`.';

/**
 * The eight Agent Executions endpoints (contract §8.10, ADR-005). No edit or
 * delete in this version.
 *
 * @param {import('fastify').FastifyInstance} app
 * @param {{ service?: ReturnType<typeof createExecutionService> }} [options]
 */
export default async function executionRoutes(app, { service } = {}) {
  const executions = service ?? createExecutionService({ repository: createExecutionRepository(app.db) });

  app.get(
    '/executions',
    {
      schema: {
        tags: TAGS,
        summary: 'List agent executions',
        description:
          'Newest first by default, without `prompt`, `timeoutSeconds`, `result` and `changedFiles`. Filters combine ' +
          'with AND. An unknown `projectId` returns `404 PROJECT_NOT_FOUND`; an unknown profile or task matches nothing.',
        querystring: listExecutionsQuerySchema,
        response: { 200: executionListResponseSchema, ...errors(400, 404) },
      },
    },
    async (request) => {
      const { query } = request;
      const { items, totalItems } = await executions.listExecutions(getActor(request), query);
      return { data: items, meta: buildPaginationMeta({ page: query.page, pageSize: query.pageSize, totalItems }) };
    },
  );

  app.post(
    '/executions',
    {
      schema: {
        tags: TAGS,
        summary: 'Queue an agent execution',
        description:
          'Stores the request with a copy of what the agents will receive. With `agents`, the main agent can start these ' +
          'profiles and cannot change files itself, and the default time limit is 1,800 seconds. Unknown references, an archived task and a ' +
          'task of another project return `422 INVALID_REFERENCE`, with one `details[]` entry each. A disabled profile ' +
          'returns `422 AGENT_PROFILE_DISABLED`, an archived project `422 PROJECT_ARCHIVED`, a project without ' +
          `\`localPath\` \`422 PROJECT_PATH_REQUIRED\`. ${QUEUE_NOTE}`,
        body: createExecutionInputSchema,
        response: { 201: executionResponseSchema, ...errors(400, 422) },
      },
    },
    async (request, reply) => {
      const execution = await executions.createExecution(getActor(request), request.body);
      return reply.code(201).send({ data: execution });
    },
  );

  app.get(
    '/executions/worker',
    {
      schema: {
        tags: TAGS,
        summary: 'Get the state of the worker',
        description:
          '`running` is true while a worker for the executions of the user is connected to the database. It does not ' +
          'say whether the worker makes progress.',
        response: { 200: executionWorkerResponseSchema, ...errors() },
      },
    },
    async (request) => ({ data: await executions.getWorker(getActor(request)) }),
  );

  app.get(
    '/executions/:executionId',
    {
      schema: {
        tags: TAGS,
        summary: 'Get an agent execution',
        description: 'Reading a failed execution succeeds: `failure` says what went wrong in the run.',
        params: executionIdParamsSchema,
        response: { 200: executionResponseSchema, ...errors(400, 404) },
      },
    },
    async (request) => ({
      data: await executions.getExecutionById(getActor(request), request.params.executionId),
    }),
  );

  app.get(
    '/executions/:executionId/events',
    {
      schema: {
        tags: TAGS,
        summary: 'Poll the events of an agent execution',
        description:
          'Events with a `sequence` above `after`, in ascending order. Send `nextAfter` as the next `after`; ask again ' +
          'at once while `hasMore` is true, and stop when the status is final and `hasMore` is false.',
        params: executionIdParamsSchema,
        querystring: listExecutionEventsQuerySchema,
        response: { 200: executionEventsResponseSchema, ...errors(400, 404) },
      },
    },
    async (request) => ({
      data: await executions.listExecutionEvents(getActor(request), request.params.executionId, request.query),
    }),
  );

  app.get(
    '/executions/:executionId/diff',
    {
      schema: {
        tags: TAGS,
        summary: 'Get the changes made by an agent execution',
        description: 'A unified diff against the commit the run started from; empty while the execution is not finished.',
        params: executionIdParamsSchema,
        response: { 200: executionDiffResponseSchema, ...errors(400, 404) },
      },
    },
    async (request) => ({
      data: await executions.getExecutionDiff(getActor(request), request.params.executionId),
    }),
  );

  app.post(
    '/executions/:executionId/cancel',
    {
      schema: {
        tags: TAGS,
        summary: 'Cancel an agent execution',
        description:
          'A queued execution is cancelled at once. A started one gets `cancelRequestedAt`, and its status changes when ' +
          'the process has stopped; repeating the request changes nothing. A finished one returns `409 EXECUTION_FINISHED`.',
        params: executionIdParamsSchema,
        response: { 200: executionResponseSchema, ...errors(400, 404, 409) },
      },
    },
    async (request) => ({
      data: await executions.cancelExecution(getActor(request), request.params.executionId),
    }),
  );

  app.post(
    '/executions/:executionId/commit',
    {
      schema: {
        tags: TAGS,
        summary: 'Commit the changes of an agent execution',
        description:
          'Stores the request; the worker makes one local commit of all changes that were shown, and `commit` tells how ' +
          'it went. It never pushes. The commit is refused, and nothing changes, when a file or `HEAD` changed since the ' +
          'end of the execution. An execution that has not finished returns `409 EXECUTION_NOT_FINISHED`, one without ' +
          'changes that DevPilot can commit `409 EXECUTION_NOT_COMMITTABLE`, and a commit that was made or requested ' +
          '`409 EXECUTION_ALREADY_COMMITTED`. After a failure the request can be repeated.',
        params: executionIdParamsSchema,
        body: commitExecutionInputSchema,
        response: { 200: executionResponseSchema, ...errors(400, 404, 409) },
      },
    },
    async (request) => ({
      data: await executions.commitExecution(getActor(request), request.params.executionId, request.body),
    }),
  );
}
