// The queue and the record of a run (architecture §8.1, ADR-005). Every write
// locks the row first, as the API does when it cancels: one of the two waits,
// statuses never go back, and event sequences never collide.
import { EXECUTION_LIMITS, isFinalExecutionStatus } from '@devpilot/contracts';

const QUEUE_LIMIT_MS = EXECUTION_LIMITS.QUEUE_HOURS_MAX * 3_600_000;
const ACTIVE = ['starting', 'running'];

/** The row is not in the state this worker left it in: someone else finished it. */
export class ExecutionLostError extends Error {
  name = 'ExecutionLostError';
}

/**
 * @param {ReturnType<typeof import('@devpilot/database').createDbClient>} db
 * @param {{ ownerId: string, now?: () => Date }} options
 */
export function createExecutionQueue(db, { ownerId, now = () => new Date() }) {
  async function appendEvent(tx, executionId, eventType, payload) {
    const { _max } = await tx.executionEvent.aggregate({ _max: { sequence: true }, where: { executionId } });
    await tx.executionEvent.create({
      data: { executionId, sequence: (_max.sequence ?? 0) + 1, eventType, payload, createdAt: now() },
    });
  }

  /** Writes a status with everything that belongs to it, and its event. */
  async function setStatus(tx, id, status, data) {
    await appendEvent(tx, id, 'status_changed', { status });
    return tx.agentExecution.update({ where: { id }, data: { ...data, status } });
  }

  const failed = ({ code, message, retryAt = null }) => ({
    failureCode: code,
    failureMessage: message.slice(0, EXECUTION_LIMITS.ERROR_MESSAGE_MAX),
    retryAt,
  });

  /** Runs `work(tx, row)` with the row locked. */
  const withLocked = (id, work) =>
    db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM agent_executions WHERE id = ${id}::uuid AND owner_id = ${ownerId}::uuid FOR UPDATE`;
      const row = await tx.agentExecution.findFirst({ where: { id, ownerId }, omit: { inputSnapshot: true, diff: true } });
      return work(tx, row);
    });

  const withActive = (id, work) =>
    withLocked(id, (tx, row) => {
      if (!row || !ACTIVE.includes(row.status)) throw new ExecutionLostError(`Execution ${id} is no longer active`);
      return work(tx, row);
    });

  const withCommitRequest = (id, work) =>
    withLocked(id, (tx, row) => {
      if (row?.commitState !== 'requested') throw new ExecutionLostError(`Execution ${id} has no open commit request`);
      return work(tx, row);
    });

  /** One step of `takeNext`: a taken or expired row, or null when there is nothing to take. */
  function takeOldest() {
    return db.$transaction(async (tx) => {
      if ((await tx.agentExecution.count({ where: { ownerId, status: { in: ACTIVE } } })) > 0) return null;
      const [oldest] = await tx.$queryRaw`
        SELECT id, created_at FROM agent_executions
        WHERE owner_id = ${ownerId}::uuid AND status = 'queued'
        ORDER BY created_at, id
        LIMIT 1
        FOR UPDATE`;
      if (!oldest) return null;
      const time = now();
      if (time - oldest.created_at > QUEUE_LIMIT_MS) {
        const message = 'The execution waited in the queue for more than 24 hours, so it was not started.';
        await setStatus(tx, oldest.id, 'failed', { ...failed({ code: 'queue_expired', message }), finishedAt: time });
        return { expired: true };
      }
      return { execution: await setStatus(tx, oldest.id, 'starting', { startedAt: time }) };
    });
  }

  return {
    /**
     * Takes the oldest queued execution, now `starting`, or returns null. The
     * ones that waited too long become `failed` on the way.
     */
    async takeNext() {
      for (;;) {
        let taken;
        try {
          taken = await takeOldest();
        } catch (error) {
          // The unique index on active executions: another worker took one at the same moment.
          if (error.code === 'P2002') return null;
          throw error;
        }
        if (!taken?.expired) return taken?.execution ?? null;
      }
    },

    /** Executions that a worker which is gone left unfinished. */
    findAbandoned: () => db.agentExecution.findMany({ where: { ownerId, status: { in: ACTIVE } } }),

    async isCancelRequested(id) {
      const row = await db.agentExecution.findFirst({ where: { id, ownerId }, select: { cancelRequestedAt: true } });
      return row?.cancelRequestedAt != null;
    },

    setBaseCommit: (id, baseCommit) =>
      withActive(id, (tx) => tx.agentExecution.update({ where: { id }, data: { baseCommit } })),

    markRunning: (id, model) => withActive(id, (tx) => setStatus(tx, id, 'running', { model })),

    addEvent: (id, { type, payload }) => withActive(id, (tx) => appendEvent(tx, id, type, payload)),

    /** Paths of the files the agent edited or wrote, as its events name them. */
    async findWrittenPaths(id) {
      const events = await db.executionEvent.findMany({
        where: { executionId: id, execution: { ownerId }, eventType: 'tool_used' },
        select: { payload: true },
      });
      const paths = events.filter(({ payload }) => ['edit', 'write'].includes(payload.tool)).map(({ payload }) => payload.path);
      return [...new Set(paths.filter((name) => name !== null))];
    },

    /**
     * Writes the outcome. `stopped` becomes `cancelled` when that was
     * requested, also in the last moment; otherwise `failure` says why.
     * An execution that is already finished stays as it is.
     *
     * @param {string} id
     * @param {{ status: 'completed' | 'failed' | 'stopped', failure?: object | null, result: string | null,
     *   changedFiles?: object[], diff?: string, diffTruncated?: boolean, changesTree?: string | null,
     *   suggestionPending?: boolean }} outcome `suggestionPending`: `finishSuggestion` follows
     * @returns {Promise<string>} the final status
     */
    finish: (id, { status, failure, result, changedFiles = [], diff = '', diffTruncated = false, changesTree = null, suggestionPending = false }) =>
      withLocked(id, async (tx, row) => {
        if (!row) throw new ExecutionLostError(`Execution ${id} does not exist`);
        if (isFinalExecutionStatus(row.status)) return row.status;
        const isCancelled = status === 'stopped' && row.cancelRequestedAt !== null;
        const final = status === 'completed' ? 'completed' : isCancelled ? 'cancelled' : 'failed';
        await setStatus(tx, id, final, {
          ...(final === 'failed' ? failed(failure) : {}),
          result,
          changedFiles,
          diff,
          diffTruncated,
          changesTree,
          suggestionPending,
          finishedAt: now(),
        });
        return final;
      }),

    /** Ends the wait for a suggested commit message: with a `message`, or with null for none. */
    async finishSuggestion(id, message) {
      await db.agentExecution.updateMany({
        where: { id, ownerId, suggestionPending: true },
        data: { suggestionPending: false, commitSuggestion: message },
      });
    },

    async isCommitRequested(id) {
      const row = await db.agentExecution.findFirst({ where: { id, ownerId }, select: { commitRequestedAt: true } });
      return row?.commitRequestedAt != null;
    },

    /** The oldest commit the owner asked for that is not finished, or null. */
    findCommitRequest: () =>
      db.agentExecution.findFirst({
        // In the form of the partial index: by the constraints, exactly the state `requested`.
        where: { ownerId, commitRequestedAt: { not: null }, commitFinishedAt: null },
        orderBy: [{ commitRequestedAt: 'asc' }, { id: 'asc' }],
        omit: { diff: true },
      }),

    /** The API accepts a request at any time, but the worker may reach it much later. */
    isCommitRequestExpired: ({ commitRequestedAt }) => now() - commitRequestedAt > QUEUE_LIMIT_MS,

    /** Notes the commit that is about to be made, before the branch moves to it. */
    setCommitHash: (id, commitHash) =>
      withCommitRequest(id, (tx) => tx.agentExecution.update({ where: { id }, data: { commitHash } })),

    /** Writes how the request ended: with the `hash` of the commit, or with a `failure`. */
    finishCommit: (id, { hash = null, failure = null }) =>
      withCommitRequest(id, (tx) =>
        tx.agentExecution.update({
          where: { id },
          data: {
            commitState: failure ? 'failed' : 'committed',
            commitHash: hash,
            commitFailureCode: failure?.code ?? null,
            commitFailureMessage: failure?.message.slice(0, EXECUTION_LIMITS.ERROR_MESSAGE_MAX) ?? null,
            commitFinishedAt: now(),
          },
        }),
      ),
  };
}
