import { z } from 'zod';

import { listResponseSchema, successResponseSchema } from '../common/api-response.schema.js';
import { idSchema } from '../common/id.schema.js';
import { paginationQueryShape } from '../common/pagination.schema.js';
import { queryIntSchema, sortQueryShape } from '../common/query.schema.js';
import { requiredTextInputSchema } from '../common/text.schema.js';
import { dateTimeSchema } from '../common/timestamp.schema.js';

/** Agent Execution limits (contract §7.8). */
export const EXECUTION_LIMITS = Object.freeze({
  PROMPT_MAX: 20_000,
  RESULT_MAX: 100_000,
  EVENT_TEXT_MAX: 20_000,
  ERROR_MESSAGE_MAX: 500,
  PATH_MAX: 1024,
  CHANGED_FILES_MAX: 1000,
  DIFF_MAX: 500_000,
  TIMEOUT_SECONDS_MIN: 60,
  TIMEOUT_SECONDS_MAX: 3600,
  TIMEOUT_SECONDS_DEFAULT: 900,
  EVENTS_PAGE_DEFAULT: 100,
  EVENTS_PAGE_MAX: 200,
  QUEUE_HOURS_MAX: 24,
});

/** Lifecycle of an execution, in order; the last three are final (contract §7.8). */
export const EXECUTION_STATUSES = Object.freeze(['queued', 'starting', 'running', 'completed', 'failed', 'cancelled']);
export const executionStatusSchema = z.enum(EXECUTION_STATUSES);

export const FINAL_EXECUTION_STATUSES = Object.freeze(['completed', 'failed', 'cancelled']);

export function isFinalExecutionStatus(status) {
  return FINAL_EXECUTION_STATUSES.includes(status);
}

/** The agent CLI that runs an execution (ADR-004). */
export const EXECUTION_ADAPTERS = Object.freeze(['claude_code']);
export const executionAdapterSchema = z.enum(EXECUTION_ADAPTERS);

/**
 * Why an execution failed (contract §7.8). Not an HTTP error code: the request
 * that reads a failed execution succeeds.
 */
export const EXECUTION_FAILURE_CODES = Object.freeze([
  'queue_expired',
  'cli_unavailable',
  'not_signed_in',
  'vendor_key_in_use',
  'plan_limit_reached',
  'project_path_unavailable',
  'working_tree_not_clean',
  'timed_out',
  'worker_stopped',
  'agent_failed',
]);
export const executionFailureCodeSchema = z.enum(EXECUTION_FAILURE_CODES);

/** What the agent did with a file. Running commands is not possible (ADR-005). */
export const EXECUTION_TOOLS = Object.freeze(['read', 'search', 'edit', 'write', 'other']);
export const executionToolSchema = z.enum(EXECUTION_TOOLS);

export const FILE_CHANGES = Object.freeze(['added', 'modified', 'deleted']);
export const fileChangeSchema = z.enum(FILE_CHANGES);

const hasParentSegment = (value) => value.split('/').includes('..');

/** Project `localPath` as returned: the real path of the folder (contract §7.1). */
export const localPathSchema = z.string().startsWith('/').max(EXECUTION_LIMITS.PATH_MAX);

/**
 * Project `localPath` as sent by a client (contract §7.1): an absolute path
 * without `..` segments; empty becomes `null` (G-16). The server also checks
 * that it is a Git working tree inside an allowed folder.
 */
export const nullableLocalPathInputSchema = z
  .string()
  .trim()
  .max(EXECUTION_LIMITS.PATH_MAX)
  .nullable()
  .transform((value) => (value === '' ? null : value))
  .refine((value) => value === null || (value.startsWith('/') && !hasParentSegment(value) && !value.includes('\0')), {
    message: 'Must be an absolute path without ".." segments',
  });

/** A path inside the project, relative to its folder: never absolute, never `..`. */
export const projectRelativePathSchema = z
  .string()
  .min(1)
  .max(EXECUTION_LIMITS.PATH_MAX)
  .refine((value) => !value.startsWith('/') && !hasParentSegment(value), {
    message: 'Must be a path inside the project',
  });

export const changedFileSchema = z.strictObject({ path: projectRelativePathSchema, change: fileChangeSchema });

/** `retryAt` is set only for `plan_limit_reached`, when the CLI reports the reset time. */
export const executionFailureSchema = z
  .strictObject({
    code: executionFailureCodeSchema,
    message: z.string().min(1).max(EXECUTION_LIMITS.ERROR_MESSAGE_MAX),
    retryAt: dateTimeSchema.nullable(),
  })
  .refine((failure) => failure.retryAt === null || failure.code === 'plan_limit_reached', {
    message: 'retryAt is only set when the plan limit was reached',
    path: ['retryAt'],
  });

const executionSummaryShape = {
  id: idSchema,
  agentProfileId: idSchema,
  agentProfileName: z.string().min(1),
  projectId: idSchema,
  projectName: z.string().min(1),
  taskId: idSchema.nullable(),
  adapter: executionAdapterSchema,
  model: z.string().min(1).nullable(),
  status: executionStatusSchema,
  failure: executionFailureSchema.nullable(),
  cancelRequestedAt: dateTimeSchema.nullable(),
  startedAt: dateTimeSchema.nullable(),
  finishedAt: dateTimeSchema.nullable(),
  createdAt: dateTimeSchema,
  updatedAt: dateTimeSchema,
};

/** Rules that tie the status to the other fields (contract §7.8). */
function checkLifecycle(execution, context) {
  const { status, startedAt, finishedAt, failure, cancelRequestedAt } = execution;
  const issue = (field, message) => context.addIssue({ code: 'custom', path: [field], message });

  if (isFinalExecutionStatus(status) !== (finishedAt !== null)) {
    issue('finishedAt', 'finishedAt must be set exactly when the status is final');
  }
  if ((status === 'failed') !== (failure !== null)) {
    issue('failure', 'failure must be set exactly when the status is failed');
  }
  if (status === 'queued' && startedAt !== null) {
    issue('startedAt', 'startedAt must be null while queued');
  }
  if (['starting', 'running', 'completed'].includes(status) && startedAt === null) {
    issue('startedAt', 'startedAt must be set once the worker took the execution');
  }
  if (status === 'cancelled' && cancelRequestedAt === null) {
    issue('cancelRequestedAt', 'cancelRequestedAt must be set when cancelled');
  }
}

/** Item of `GET /executions`: an execution without its long texts and files. */
export const executionSummarySchema = z.strictObject(executionSummaryShape).superRefine(checkLifecycle);

/**
 * Agent Execution DTO (contract §7.8): one run of an agent profile on a
 * project. The names are copies made at creation, so later edits of the
 * profile or project do not change them.
 */
export const executionSchema = z
  .strictObject({
    ...executionSummaryShape,
    prompt: z.string().min(1).max(EXECUTION_LIMITS.PROMPT_MAX),
    timeoutSeconds: z.number().int().min(EXECUTION_LIMITS.TIMEOUT_SECONDS_MIN).max(EXECUTION_LIMITS.TIMEOUT_SECONDS_MAX),
    result: z.string().max(EXECUTION_LIMITS.RESULT_MAX).nullable(),
    changedFiles: z.array(changedFileSchema).max(EXECUTION_LIMITS.CHANGED_FILES_MAX),
  })
  .superRefine(checkLifecycle);

/** `POST /executions` body (contract §8.10). The service checks every reference. */
export const createExecutionInputSchema = z.strictObject({
  agentProfileId: idSchema,
  projectId: idSchema,
  taskId: idSchema.nullable().default(null),
  prompt: requiredTextInputSchema(EXECUTION_LIMITS.PROMPT_MAX),
  timeoutSeconds: z
    .number()
    .int()
    .min(EXECUTION_LIMITS.TIMEOUT_SECONDS_MIN)
    .max(EXECUTION_LIMITS.TIMEOUT_SECONDS_MAX)
    .default(EXECUTION_LIMITS.TIMEOUT_SECONDS_DEFAULT),
});

export const EXECUTION_SORT_FIELDS = Object.freeze(['createdAt', 'updatedAt']);

/** `GET /executions` query (contract §8.10): newest first. */
export const listExecutionsQuerySchema = z.strictObject({
  ...paginationQueryShape,
  projectId: idSchema.optional(),
  agentProfileId: idSchema.optional(),
  taskId: idSchema.optional(),
  status: executionStatusSchema.optional(),
  ...sortQueryShape(EXECUTION_SORT_FIELDS, { defaultSortBy: 'createdAt' }),
});

/** Path params of `/executions/:executionId` routes. */
export const executionIdParamsSchema = z.strictObject({ executionId: idSchema });

const eventShape = (type, shape) =>
  z.strictObject({
    sequence: z.number().int().min(1),
    type: z.literal(type),
    createdAt: dateTimeSchema,
    ...shape,
  });

/** Null when the action has no single path, or its path is outside the project. */
const eventPathSchema = projectRelativePathSchema.nullable();

/**
 * One visible step of an execution (contract §7.8), in DevPilot's own terms:
 * raw CLI events, file contents and the model's thinking are never included.
 */
export const executionEventSchema = z.discriminatedUnion('type', [
  eventShape('status_changed', { status: executionStatusSchema }),
  eventShape('message', { text: z.string().min(1).max(EXECUTION_LIMITS.EVENT_TEXT_MAX) }),
  eventShape('tool_used', { tool: executionToolSchema, path: eventPathSchema, succeeded: z.boolean() }),
  eventShape('action_denied', { tool: executionToolSchema, path: eventPathSchema }),
]);

export const EXECUTION_EVENT_TYPES = Object.freeze(['status_changed', 'message', 'tool_used', 'action_denied']);

/** `GET /executions/:executionId/events` query: events with a sequence above `after`. */
export const listExecutionEventsQuerySchema = z.strictObject({
  after: queryIntSchema.pipe(z.number().min(0)).default(0),
  limit: queryIntSchema
    .pipe(z.number().min(1).max(EXECUTION_LIMITS.EVENTS_PAGE_MAX))
    .default(EXECUTION_LIMITS.EVENTS_PAGE_DEFAULT),
});

/**
 * One answer to a polling client: the new events in ascending order, the
 * current status, the `after` value of the next request, and whether more
 * events are already waiting.
 */
export const executionEventsPageSchema = z
  .strictObject({
    status: executionStatusSchema,
    events: z.array(executionEventSchema).max(EXECUTION_LIMITS.EVENTS_PAGE_MAX),
    nextAfter: z.number().int().min(0),
    hasMore: z.boolean(),
  })
  .superRefine(({ events, nextAfter }, context) => {
    if (events.some((event, index) => index > 0 && event.sequence <= events[index - 1].sequence)) {
      context.addIssue({ code: 'custom', path: ['events'], message: 'events must be in ascending sequence order' });
    }
    if (events.length > 0 && nextAfter !== events.at(-1).sequence) {
      context.addIssue({ code: 'custom', path: ['nextAfter'], message: 'nextAfter must be the last sequence' });
    }
  });

/** Unified diff of the changed files; `truncated` when it was cut at the limit. */
export const executionDiffSchema = z.strictObject({
  diff: z.string().max(EXECUTION_LIMITS.DIFF_MAX),
  truncated: z.boolean(),
});

/** `{ data: Execution }`: create, get and cancel. */
export const executionResponseSchema = successResponseSchema(executionSchema);

/** `{ data: ExecutionSummary[], meta }`: `GET /executions`. */
export const executionListResponseSchema = listResponseSchema(executionSummarySchema);

/** `{ data: { status, events, nextAfter, hasMore } }`. */
export const executionEventsResponseSchema = successResponseSchema(executionEventsPageSchema);

/** `{ data: { diff, truncated } }`. */
export const executionDiffResponseSchema = successResponseSchema(executionDiffSchema);
