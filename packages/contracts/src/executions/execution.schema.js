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
  /** Of a run with added agents. */
  ORCHESTRATED_TIMEOUT_SECONDS_DEFAULT: 1800,
  EVENTS_PAGE_DEFAULT: 100,
  EVENTS_PAGE_MAX: 200,
  QUEUE_HOURS_MAX: 24,
  COMMIT_MESSAGE_MAX: 10_000,
  COMMIT_SUGGESTION_MINUTES_MAX: 2,
  /** Agents added to a run, and how often they may be started (ADR-008). */
  AGENTS_MAX: 6,
  AGENT_CALLS_MAX: 10,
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
  'agent_limit_reached',
  'agent_failed',
]);
export const executionFailureCodeSchema = z.enum(EXECUTION_FAILURE_CODES);

/**
 * The commit of a run's changes (contract §7.8): `available` accepts a
 * request, and so does `failed`; `unavailable` has nothing DevPilot may commit.
 */
export const EXECUTION_COMMIT_STATES = Object.freeze(['unavailable', 'available', 'requested', 'committed', 'failed']);
export const executionCommitStateSchema = z.enum(EXECUTION_COMMIT_STATES);

/**
 * The suggested commit message (contract §7.8, D-022): `writing` is over at
 * most `COMMIT_SUGGESTION_MINUTES_MAX` after the execution finished.
 */
export const COMMIT_SUGGESTION_STATES = Object.freeze(['none', 'writing', 'ready']);
export const commitSuggestionStateSchema = z.enum(COMMIT_SUGGESTION_STATES);

/** Why a requested commit was not made (contract §7.8). Like a failure code, not an HTTP error. */
export const EXECUTION_COMMIT_FAILURE_CODES = Object.freeze([
  'request_expired',
  'project_path_unavailable',
  'filter_not_allowed',
  'head_moved',
  'changes_differ',
  'author_unknown',
  'commit_failed',
]);
export const executionCommitFailureCodeSchema = z.enum(EXECUTION_COMMIT_FAILURE_CODES);

/** What the agent did with a file. Running commands is not possible (ADR-005). */
export const EXECUTION_TOOLS = Object.freeze(['read', 'search', 'edit', 'write', 'other']);
export const executionToolSchema = z.enum(EXECUTION_TOOLS);

export const FILE_CHANGES = Object.freeze(['added', 'modified', 'deleted']);
export const fileChangeSchema = z.enum(FILE_CHANGES);

const hasParentSegment = (value) => value.split('/').includes('..');

/** An absolute path without `..` segments and NUL characters. */
export const isAbsoluteLocalPath = (value) => value.startsWith('/') && !hasParentSegment(value) && !value.includes('\0');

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
  .refine((value) => value === null || isAbsoluteLocalPath(value), {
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

/** `ignored`: the agent wrote it, but Git ignores it, so it is never part of the commit. */
export const changedFileSchema = z.strictObject({
  path: projectRelativePathSchema,
  change: fileChangeSchema,
  ignored: z.boolean(),
});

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

/** Untrusted text of a model, made from the diff: the owner reads and edits it before anything is committed. */
export const commitSuggestionSchema = z
  .strictObject({
    state: commitSuggestionStateSchema,
    message: z.string().min(1).max(EXECUTION_LIMITS.COMMIT_MESSAGE_MAX).nullable(),
  })
  .refine(({ state, message }) => (state === 'ready') === (message !== null), {
    message: 'message must be set exactly when the state is ready',
    path: ['message'],
  });

/** Reports every item of `agents` that repeats the profile of an earlier one. */
export function checkUniqueAgents(agents, context) {
  const seen = new Set();
  for (const [index, { agentProfileId }] of agents.entries()) {
    if (seen.has(agentProfileId)) {
      context.addIssue({ code: 'custom', path: [index, 'agentProfileId'], message: 'Each agent can be added once' });
    }
    seen.add(agentProfileId);
  }
}

/**
 * The agents that the main agent of a run may start (contract §7.8, ADR-008),
 * in the order of the request. The names are copies made at creation.
 */
export const executionAgentsSchema = z
  .array(z.strictObject({ agentProfileId: idSchema, agentProfileName: z.string().min(1), canEdit: z.boolean() }))
  .max(EXECUTION_LIMITS.AGENTS_MAX)
  .superRefine(checkUniqueAgents);

const COMMIT_REQUESTED = ['requested', 'committed', 'failed'];
const COMMIT_FINISHED = ['committed', 'failed'];

/** The commit of a run's changes, made only when the owner asks for it (contract §7.8, D-018). */
export const executionCommitSchema = z
  .strictObject({
    state: executionCommitStateSchema,
    message: z.string().min(1).max(EXECUTION_LIMITS.COMMIT_MESSAGE_MAX).nullable(),
    hash: z.string().regex(/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/).nullable(),
    failure: z
      .strictObject({
        code: executionCommitFailureCodeSchema,
        message: z.string().min(1).max(EXECUTION_LIMITS.ERROR_MESSAGE_MAX),
      })
      .nullable(),
    requestedAt: dateTimeSchema.nullable(),
    finishedAt: dateTimeSchema.nullable(),
    suggestion: commitSuggestionSchema,
  })
  .superRefine((commit, context) => {
    const { state } = commit;
    if (state === 'unavailable' && commit.suggestion.state !== 'none') {
      context.addIssue({ code: 'custom', path: ['suggestion', 'state'], message: 'There is nothing to suggest a message for' });
    }
    const expected = {
      message: COMMIT_REQUESTED.includes(state),
      requestedAt: COMMIT_REQUESTED.includes(state),
      finishedAt: COMMIT_FINISHED.includes(state),
      hash: state === 'committed',
      failure: state === 'failed',
    };
    for (const [field, isSet] of Object.entries(expected)) {
      if ((commit[field] !== null) !== isSet) {
        context.addIssue({ code: 'custom', path: [field], message: `${field} does not fit the state ${state}` });
      }
    }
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
    agents: executionAgentsSchema,
    prompt: z.string().min(1).max(EXECUTION_LIMITS.PROMPT_MAX),
    timeoutSeconds: z.number().int().min(EXECUTION_LIMITS.TIMEOUT_SECONDS_MIN).max(EXECUTION_LIMITS.TIMEOUT_SECONDS_MAX),
    result: z.string().max(EXECUTION_LIMITS.RESULT_MAX).nullable(),
    changedFiles: z.array(changedFileSchema).max(EXECUTION_LIMITS.CHANGED_FILES_MAX),
    commit: executionCommitSchema,
  })
  .superRefine(checkLifecycle)
  .refine(({ status, commit }) => isFinalExecutionStatus(status) || commit.state === 'unavailable', {
    message: 'Only a finished execution can be committed',
    path: ['commit', 'state'],
  });

/** The agents the main agent of a run may start, as sent by a client (ADR-008). */
export const executionAgentsInputSchema = z
  .array(z.strictObject({ agentProfileId: idSchema, canEdit: z.boolean() }))
  .max(EXECUTION_LIMITS.AGENTS_MAX)
  .superRefine(checkUniqueAgents);

/**
 * `POST /executions` body (contract §8.10). The service checks every
 * reference. The default time limit is longer with added agents.
 */
export const createExecutionInputSchema = z
  .strictObject({
    agentProfileId: idSchema,
    projectId: idSchema,
    taskId: idSchema.nullable().default(null),
    prompt: requiredTextInputSchema(EXECUTION_LIMITS.PROMPT_MAX),
    agents: executionAgentsInputSchema.default([]),
    timeoutSeconds: z.number().int().min(EXECUTION_LIMITS.TIMEOUT_SECONDS_MIN).max(EXECUTION_LIMITS.TIMEOUT_SECONDS_MAX).optional(),
  })
  .superRefine(({ agentProfileId, agents }, context) => {
    const index = agents.findIndex((agent) => agent.agentProfileId === agentProfileId);
    if (index !== -1) {
      context.addIssue({ code: 'custom', path: ['agents', index, 'agentProfileId'], message: 'The agent of the run cannot start itself' });
    }
  })
  .transform((input) => ({
    ...input,
    timeoutSeconds:
      input.timeoutSeconds ??
      EXECUTION_LIMITS[input.agents.length > 0 ? 'ORCHESTRATED_TIMEOUT_SECONDS_DEFAULT' : 'TIMEOUT_SECONDS_DEFAULT'],
  }));

/** `POST /executions/:executionId/commit` body (contract §8.10). Git refuses a NUL character in a message. */
export const commitExecutionInputSchema = z.strictObject({
  message: requiredTextInputSchema(EXECUTION_LIMITS.COMMIT_MESSAGE_MAX).refine((value) => !value.includes('\0'), {
    message: 'Must not contain a NUL character',
  }),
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

/** The number of a start of an agent within the run: one profile can be started twice, also at the same time. */
const agentCallSchema = z.number().int().min(1).max(EXECUTION_LIMITS.AGENT_CALLS_MAX);
/** Null for a step of the main agent. */
const stepAgentCallSchema = agentCallSchema.nullable();

/** Null when the action has no single path, or its path is outside the project. */
const eventPathSchema = projectRelativePathSchema.nullable();
const eventTextSchema = z.string().min(1).max(EXECUTION_LIMITS.EVENT_TEXT_MAX);

/**
 * One visible step of an execution (contract §7.8), in DevPilot's own terms:
 * raw CLI events, file contents and the model's thinking are never included.
 */
export const executionEventSchema = z.discriminatedUnion('type', [
  eventShape('status_changed', { status: executionStatusSchema }),
  eventShape('message', { agentCall: stepAgentCallSchema, text: eventTextSchema }),
  eventShape('tool_used', { agentCall: stepAgentCallSchema, tool: executionToolSchema, path: eventPathSchema, succeeded: z.boolean() }),
  eventShape('action_denied', { agentCall: stepAgentCallSchema, tool: executionToolSchema, path: eventPathSchema }),
  eventShape('agent_started', { agentCall: agentCallSchema, agentProfileId: idSchema, text: eventTextSchema }),
  eventShape('agent_finished', { agentCall: agentCallSchema, succeeded: z.boolean() }),
]);

export const EXECUTION_EVENT_TYPES = Object.freeze([
  'status_changed',
  'message',
  'tool_used',
  'action_denied',
  'agent_started',
  'agent_finished',
]);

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

/**
 * Whether a worker is connected (contract §7.8). It says nothing about
 * progress: a connected worker may be busy with another execution.
 */
export const executionWorkerSchema = z.strictObject({ running: z.boolean() });

/** `{ data: Execution }`: create, get, cancel and commit. */
export const executionResponseSchema = successResponseSchema(executionSchema);

/** `{ data: ExecutionSummary[], meta }`: `GET /executions`. */
export const executionListResponseSchema = listResponseSchema(executionSummarySchema);

/** `{ data: { status, events, nextAfter, hasMore } }`. */
export const executionEventsResponseSchema = successResponseSchema(executionEventsPageSchema);

/** `{ data: { diff, truncated } }`. */
export const executionDiffResponseSchema = successResponseSchema(executionDiffSchema);

/** `{ data: { running } }`: `GET /executions/worker`. */
export const executionWorkerResponseSchema = successResponseSchema(executionWorkerSchema);
