import { workerLockName } from '../../common/worker-lock.js';

/** Columns the API never returns with an execution; the diff has its own endpoint. */
const HIDDEN = Object.freeze({ inputSnapshot: true, diff: true });

/** Long columns that list items leave out as well (contract §7.8). */
const HIDDEN_IN_LISTS = Object.freeze({ ...HIDDEN, prompt: true, result: true, changedFiles: true, commitMessage: true, commitSuggestion: true });

/** The largest value of the `INTEGER` column `sequence`. */
const MAX_SEQUENCE = 2_147_483_647;

/** The added agents of an execution, in the order of the request. */
const WITH_AGENTS = Object.freeze({ agents: { orderBy: { position: 'asc' } } });

/** Reads and writes that run inside one transaction (`tx`). */
function transactionRepository(tx) {
  /**
   * Share-locks one row of the actor: an edit or archive of it waits until
   * this transaction ends, so the checks, the names and the snapshot agree.
   */
  const lockForShare = {
    agentProfile: (ownerId, id) =>
      tx.$queryRaw`SELECT id FROM agent_profiles WHERE id = ${id}::uuid AND owner_id = ${ownerId}::uuid FOR SHARE`,
    task: (ownerId, id) =>
      tx.$queryRaw`SELECT id FROM tasks WHERE id = ${id}::uuid AND owner_id = ${ownerId}::uuid FOR SHARE`,
    project: (ownerId, id) =>
      tx.$queryRaw`SELECT id FROM projects WHERE id = ${id}::uuid AND owner_id = ${ownerId}::uuid FOR SHARE`,
  };

  async function findLocked(model, ownerId, id) {
    const rows = await lockForShare[model](ownerId, id);
    return rows.length === 0 ? null : tx[model].findFirst({ where: { id, ownerId } });
  }

  return {
    /** The actor's record with a share lock, or null. */
    lockProfile: (ownerId, id) => findLocked('agentProfile', ownerId, id),
    lockTask: (ownerId, id) => findLocked('task', ownerId, id),
    lockProject: (ownerId, id) => findLocked('project', ownerId, id),

    /** The documents linked to a profile that are not archived, in ascending ID order. */
    linkedDocuments(ownerId, agentProfileId) {
      return tx.knowledgeDocument.findMany({
        where: { ownerId, archivedAt: null, agentProfiles: { some: { agentProfileId } } },
        orderBy: { id: 'asc' },
      });
    },

    /** Puts an execution in the queue: a row with the default status `queued`, and one for each added agent. */
    create(ownerId, { agents, ...data }) {
      return tx.agentExecution.create({
        data: { ...data, ownerId, agents: { create: agents.map((agent, position) => ({ ...agent, position })) } },
        omit: HIDDEN,
        include: WITH_AGENTS,
      });
    },

    /**
     * The actor's execution, locked until the transaction ends, or null. The
     * worker changes the status of the same row, so one of the two waits.
     */
    async lockExecution(ownerId, id) {
      const rows = await tx.$queryRaw`
        SELECT id FROM agent_executions
        WHERE id = ${id}::uuid AND owner_id = ${ownerId}::uuid
        FOR UPDATE`;
      return rows.length === 0 ? null : tx.agentExecution.findFirst({ where: { id, ownerId }, omit: HIDDEN, include: WITH_AGENTS });
    },

    /** Updates an execution this transaction has locked (owner already checked). */
    update(id, data) {
      return tx.agentExecution.update({ where: { id }, data, omit: HIDDEN, include: WITH_AGENTS });
    },

    /** Appends an event to an execution this transaction has locked, so sequences never collide. */
    async appendEvent(executionId, eventType, payload, createdAt) {
      const { _max } = await tx.executionEvent.aggregate({ _max: { sequence: true }, where: { executionId } });
      await tx.executionEvent.create({
        data: { executionId, sequence: (_max.sequence ?? 0) + 1, eventType, payload, createdAt },
      });
    },
  };
}

/**
 * Agent Executions persistence (architecture §8.1, ADR-005): the table is
 * the record of a run and the queue. Every query is scoped by `ownerId`.
 *
 * @param {ReturnType<typeof import('@devpilot/database').createDbClient>} db
 */
export function createExecutionRepository(db) {
  return {
    /**
     * One snapshot for the page and the count. `id` breaks ties, so pages
     * never overlap or skip records.
     *
     * @param {string} ownerId
     * @param {{ page: number, pageSize: number, projectId?: string, agentProfileId?: string,
     *   taskId?: string, status?: string, sortBy: 'createdAt'|'updatedAt', sortOrder: 'asc'|'desc' }} query
     */
    async list(ownerId, { page, pageSize, projectId, agentProfileId, taskId, status, sortBy, sortOrder }) {
      // Prisma leaves out filters that are undefined.
      const where = { ownerId, projectId, agentProfileId, taskId, status };
      const [items, totalItems] = await db.$transaction([
        db.agentExecution.findMany({
          where,
          omit: HIDDEN_IN_LISTS,
          orderBy: [{ [sortBy]: sortOrder }, { id: sortOrder }],
          skip: (page - 1) * pageSize,
          take: pageSize,
        }),
        db.agentExecution.count({ where }),
      ]);
      return { items, totalItems };
    },

    findById(ownerId, id) {
      return db.agentExecution.findFirst({ where: { id, ownerId }, omit: HIDDEN, include: WITH_AGENTS });
    },

    findDiff(ownerId, id) {
      return db.agentExecution.findFirst({
        where: { id, ownerId },
        select: { status: true, diff: true, diffTruncated: true },
      });
    },

    /**
     * The status and up to `take` events after `after`, from one snapshot: a
     * final status is never returned without the events written before it.
     *
     * @returns {Promise<{ status: string, events: object[] } | null>}
     */
    findEvents(ownerId, id, { after, take }) {
      return db.$transaction(
        async (tx) => {
          const execution = await tx.agentExecution.findFirst({ where: { id, ownerId }, select: { status: true } });
          if (!execution) return null;
          const events = await tx.executionEvent.findMany({
            where: { executionId: id, sequence: { gt: Math.min(after, MAX_SEQUENCE) } },
            orderBy: { sequence: 'asc' },
            take,
          });
          return { status: execution.status, events };
        },
        { isolationLevel: 'RepeatableRead' },
      );
    },

    /**
     * Whether a worker holds the lock of this owner. Only reads `pg_locks`:
     * trying to take the lock could make a worker that starts now give up.
     * `objsubid = 1` marks a lock with one 64-bit key, split over two columns.
     */
    async isWorkerRunning(ownerId) {
      const [{ running }] = await db.$queryRaw`
        SELECT EXISTS (
          SELECT 1 FROM pg_locks
          WHERE locktype = 'advisory' AND granted AND objsubid = 1
            AND database = (SELECT oid FROM pg_database WHERE datname = current_database())
            AND ((classid::bigint << 32) | objid::bigint) = hashtextextended(${workerLockName(ownerId)}::text, 0)
        ) AS running`;
      return running;
    },

    /** Whether the actor has this project, active or archived (the list filter). */
    async projectExists(ownerId, projectId) {
      return (await db.project.count({ where: { id: projectId, ownerId } })) > 0;
    },

    /** Runs `work` with the transaction-scoped reads and writes in one transaction. */
    transaction(work) {
      return db.$transaction((tx) => work(transactionRepository(tx)));
    },
  };
}
