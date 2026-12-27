import { EXECUTION_LIMITS } from '@devpilot/contracts';

const SUGGESTION_LIMIT_MS = EXECUTION_LIMITS.COMMIT_SUGGESTION_MINUTES_MAX * 60_000;

const toIso = (date) => (date ? date.toISOString() : null);

/**
 * Persistence record → list item (contract §7.8). Field by field, so the
 * owner, the input snapshot, the base commit and the tree never reach a client.
 */
export function toExecutionSummaryDto(record) {
  return {
    id: record.id,
    agentProfileId: record.agentProfileId,
    agentProfileName: record.agentProfileName,
    projectId: record.projectId,
    projectName: record.projectName,
    taskId: record.taskId,
    adapter: record.adapter,
    model: record.model,
    status: record.status,
    failure:
      record.failureCode === null
        ? null
        : { code: record.failureCode, message: record.failureMessage, retryAt: toIso(record.retryAt) },
    cancelRequestedAt: toIso(record.cancelRequestedAt),
    startedAt: toIso(record.startedAt),
    finishedAt: toIso(record.finishedAt),
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  };
}

/** After a crash of the worker nobody ends a pending suggestion, so it counts only for a while. */
function toSuggestionDto({ commitSuggestion, suggestionPending, finishedAt }, now) {
  if (commitSuggestion !== null) return { state: 'ready', message: commitSuggestion };
  return { state: suggestionPending && now - finishedAt < SUGGESTION_LIMIT_MS ? 'writing' : 'none', message: null };
}

/** The commit of the changes. The hash of one that is only being made is not returned. */
function toCommitDto(record, now) {
  const state = record.commitState ?? (record.changesTree === null ? 'unavailable' : 'available');
  return {
    state,
    message: record.commitMessage,
    hash: state === 'committed' ? record.commitHash : null,
    failure:
      record.commitFailureCode === null
        ? null
        : { code: record.commitFailureCode, message: record.commitFailureMessage },
    requestedAt: toIso(record.commitRequestedAt),
    finishedAt: toIso(record.commitFinishedAt),
    suggestion: toSuggestionDto(record, now),
  };
}

/** Persistence record → Execution DTO (contract §7.8). Older rows have no `ignored`. */
export function toExecutionDto(record, now) {
  return {
    ...toExecutionSummaryDto(record),
    agents: record.agents.map(({ agentProfileId, agentProfileName, canEdit }) => ({ agentProfileId, agentProfileName, canEdit })),
    prompt: record.prompt,
    timeoutSeconds: record.timeoutSeconds,
    result: record.result,
    changedFiles: record.changedFiles.map(({ path, change, ignored = false }) => ({ path, change, ignored })),
    commit: toCommitDto(record, now),
  };
}

/** The payload fields each event type returns; anything else stored is left out. */
const EVENT_FIELDS = Object.freeze({
  status_changed: ['status'],
  message: ['agentCall', 'text'],
  tool_used: ['agentCall', 'tool', 'path', 'succeeded'],
  action_denied: ['agentCall', 'tool', 'path'],
  agent_started: ['agentCall', 'agentProfileId', 'text'],
  agent_finished: ['agentCall', 'succeeded'],
});

/** Persistence record → execution event (contract §7.8). A step without a stored `agentCall` is one of the main agent. */
export function toExecutionEventDto({ sequence, eventType, payload, createdAt }) {
  return {
    sequence,
    type: eventType,
    createdAt: createdAt.toISOString(),
    ...Object.fromEntries(EVENT_FIELDS[eventType].map((field) => [field, payload[field] ?? null])),
  };
}

/** What one agent is: its profile and the documents linked to it. */
function toAgentSnapshot({ profile, documents }) {
  return {
    profile: {
      name: profile.name,
      role: profile.role,
      instructions: profile.instructions,
      capabilities: [...profile.capabilities],
    },
    knowledgeDocuments: documents.map(({ id, title, category, content }) => ({ id, title, category, content })),
  };
}

/**
 * What the agent will receive, copied when the execution is created
 * (ADR-005, decision 8): later edits of the records do not change a waiting
 * run. The prompt has a column of its own. Never returned by the API.
 * `version` lets the worker recognize the shape of older rows. Added agents
 * (ADR-008) make it version 2, so that a worker which does not know them
 * refuses the run instead of starting it without them.
 */
export function toInputSnapshot({ profile, project, documents, task, agents = [] }) {
  return {
    version: agents.length > 0 ? 2 : 1,
    ...toAgentSnapshot({ profile, documents }),
    project: { name: project.name, instructions: project.instructions, localPath: project.localPath },
    task: task && { title: task.title, description: task.description },
    ...(agents.length > 0 && {
      agents: agents.map((agent) => ({ agentProfileId: agent.profile.id, canEdit: agent.canEdit, ...toAgentSnapshot(agent) })),
    }),
  };
}
