import { isFinalExecutionStatus } from '@devpilot/contracts';

import { isUuid } from '../../common/ids.js';

import {
  agentProfileDisabled,
  executionAlreadyCommitted,
  executionFinished,
  executionNotCommittable,
  executionNotFinished,
  executionNotFound,
  invalidReference,
  projectArchived,
  projectNotFound,
  projectPathRequired,
} from './execution.errors.js';
import { toExecutionDto, toExecutionEventDto, toExecutionSummaryDto, toInputSnapshot } from './execution.mapper.js';

/**
 * Agent execution use cases (contract §8.10, ADR-005). The API only keeps
 * the records and the queue: it never starts an agent and runs no Git command.
 * The worker takes the queued rows and the requested commits.
 *
 * @param {{ repository: ReturnType<typeof import('./execution.repository.js').createExecutionRepository>,
 *   now?: () => Date }} deps
 */
export function createExecutionService({ repository, now = () => new Date() }) {
  const toDto = (record) => toExecutionDto(record, now());

  /** `find(id)`, or 404 for a malformed, unknown or foreign ID. */
  async function orNotFound(executionId, find) {
    const found = isUuid(executionId) ? await find(executionId) : null;
    if (!found) throw executionNotFound();
    return found;
  }

  /**
   * The referenced records, locked for the transaction. All bad references
   * are reported together; then come the rules about the records themselves.
   */
  async function requireReferences(repo, actor, input) {
    const lock = (find, id) => (isUuid(id) ? find(actor.id, id) : null);
    const profile = await lock(repo.lockProfile, input.agentProfileId);
    const task = input.taskId === null ? null : await lock(repo.lockTask, input.taskId);
    const project = await lock(repo.lockProject, input.projectId);
    const agents = [];
    for (const { agentProfileId, canEdit } of input.agents ?? []) {
      agents.push({ profile: await lock(repo.lockProfile, agentProfileId), canEdit });
    }

    const details = [];
    const reject = (field, code, message) => details.push({ field, code, message });
    if (!profile) reject('agentProfileId', 'not_found', 'The agent profile does not exist.');
    if (!project) reject('projectId', 'not_found', 'The project does not exist.');
    if (input.taskId !== null) {
      if (!task) reject('taskId', 'not_found', 'The task does not exist.');
      else if (task.archivedAt) reject('taskId', 'archived', 'The task is archived.');
      else if (project && task.projectId !== null && task.projectId !== project.id) {
        reject('taskId', 'other_project', 'The task belongs to another project.');
      }
    }
    for (const [index, agent] of agents.entries()) {
      if (!agent.profile) reject(`agents.${index}.agentProfileId`, 'not_found', 'The agent profile does not exist.');
    }
    if (details.length > 0) throw invalidReference(details);

    if ([profile, ...agents.map((agent) => agent.profile)].some(({ isEnabled }) => !isEnabled)) throw agentProfileDisabled();
    if (project.status !== 'active') throw projectArchived();
    if (project.localPath === null) throw projectPathRequired();
    return { profile, project, task, agents };
  }

  return {
    /**
     * A `projectId` filter must name one of the actor's projects, as in the
     * other lists. An unknown profile or task simply matches nothing.
     */
    async listExecutions(actor, query) {
      const { projectId, agentProfileId, taskId } = query;
      if (projectId !== undefined && !(isUuid(projectId) && (await repository.projectExists(actor.id, projectId)))) {
        throw projectNotFound();
      }
      if ([agentProfileId, taskId].some((id) => id !== undefined && !isUuid(id))) return { items: [], totalItems: 0 };
      const { items, totalItems } = await repository.list(actor.id, query);
      return { items: items.map(toExecutionSummaryDto), totalItems };
    },

    /** Whether the worker is connected; not whether it makes progress. */
    async getWorker(actor) {
      return { running: await repository.isWorkerRunning(actor.id) };
    },

    /**
     * Queues a run with a copy of everything the agents will receive. The
     * endpoint does not accept `agents` yet (contract §21).
     */
    createExecution(actor, input) {
      return repository.transaction(async (repo) => {
        const { profile, project, task, agents } = await requireReferences(repo, actor, input);
        const documents = await repo.linkedDocuments(actor.id, profile.id);
        for (const agent of agents) agent.documents = await repo.linkedDocuments(actor.id, agent.profile.id);
        const execution = await repo.create(actor.id, {
          agentProfileId: profile.id,
          agentProfileName: profile.name,
          projectId: project.id,
          projectName: project.name,
          taskId: task?.id ?? null,
          prompt: input.prompt,
          timeoutSeconds: input.timeoutSeconds,
          inputSnapshot: toInputSnapshot({ profile, project, documents, task, agents }),
          agents: agents.map((agent) => ({
            agentProfileId: agent.profile.id,
            agentProfileName: agent.profile.name,
            canEdit: agent.canEdit,
          })),
        });
        return toDto(execution);
      });
    },

    async getExecutionById(actor, executionId) {
      return toDto(await orNotFound(executionId, (id) => repository.findById(actor.id, id)));
    },

    /** One poll: the events after `after`, and the value to send next time. */
    async listExecutionEvents(actor, executionId, { after, limit }) {
      const { status, events } = await orNotFound(executionId, (id) =>
        repository.findEvents(actor.id, id, { after, take: limit + 1 }),
      );
      const page = events.slice(0, limit).map(toExecutionEventDto);
      return { status, events: page, nextAfter: page.at(-1)?.sequence ?? after, hasMore: events.length > limit };
    },

    /** Empty until the execution has finished: the diff is taken when the run ends. */
    async getExecutionDiff(actor, executionId) {
      const { status, diff, diffTruncated } = await orNotFound(executionId, (id) => repository.findDiff(actor.id, id));
      return isFinalExecutionStatus(status) ? { diff, truncated: diffTruncated } : { diff: '', truncated: false };
    },

    /**
     * A queued execution is cancelled at once. For a started one only the
     * request is stored: the worker stops the process and changes the status.
     */
    cancelExecution(actor, executionId) {
      return repository.transaction(async (repo) => {
        const execution = await orNotFound(executionId, (id) => repo.lockExecution(actor.id, id));
        if (isFinalExecutionStatus(execution.status)) throw executionFinished();
        if (execution.cancelRequestedAt) return toDto(execution);

        const cancelRequestedAt = now();
        if (execution.status !== 'queued') {
          return toDto(await repo.update(execution.id, { cancelRequestedAt }));
        }
        await repo.appendEvent(execution.id, 'status_changed', { status: 'cancelled' }, cancelRequestedAt);
        return toDto(
          await repo.update(execution.id, {
            status: 'cancelled',
            cancelRequestedAt,
            finishedAt: cancelRequestedAt,
          }),
        );
      });
    },

    /**
     * Stores the owner's request to commit the changes; the worker makes the
     * commit. A failed one can be asked for again.
     */
    commitExecution(actor, executionId, { message }) {
      return repository.transaction(async (repo) => {
        const execution = await orNotFound(executionId, (id) => repo.lockExecution(actor.id, id));
        if (!isFinalExecutionStatus(execution.status)) throw executionNotFinished();
        if (['requested', 'committed'].includes(execution.commitState)) throw executionAlreadyCommitted();
        if (execution.changesTree === null) throw executionNotCommittable();
        return toDto(
          await repo.update(execution.id, {
            commitState: 'requested',
            commitMessage: message,
            commitRequestedAt: now(),
            commitFinishedAt: null,
            commitFailureCode: null,
            commitFailureMessage: null,
          }),
        );
      });
    },
  };
}
