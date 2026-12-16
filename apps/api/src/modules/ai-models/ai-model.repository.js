/** `GET /ai-models` filters → Prisma `where` (contract §8.5, G-11, G-17). */
function listWhere(ownerId, { q, providerId, isPreferred }) {
  return {
    ownerId,
    ...(providerId === undefined ? {} : { providerId }),
    ...(isPreferred === undefined ? {} : { isPreferred }),
    ...(q
      ? {
          OR: [
            { name: { contains: q, mode: 'insensitive' } },
            { modelKey: { contains: q, mode: 'insensitive' } },
          ],
        }
      : {}),
  };
}

/**
 * Whether the actor has this provider. `client` is the Prisma client or a
 * transaction client.
 */
async function providerExists(client, ownerId, providerId) {
  return (await client.aiProvider.count({ where: { id: providerId, ownerId } })) > 0;
}

/**
 * Writes inside one transaction. A write that makes a model preferred first
 * takes the owner's preferred-model lock, then clears the previous preferred
 * model, so two concurrent switches run one after the other and the partial
 * unique index (one preferred model per owner) is never hit.
 *
 * @param {Parameters<Parameters<ReturnType<typeof import('@devpilot/database').createDbClient>['$transaction']>[0]>[0]} tx
 */
function transactionRepository(tx) {
  async function clearPreferred(ownerId, exceptId) {
    // Transaction-scoped advisory lock, keyed by the owner: released at commit or rollback.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`ai_models.preferred:${ownerId}`}, 0))`;
    await tx.aiModel.updateMany({
      where: { ownerId, isPreferred: true, ...(exceptId ? { id: { not: exceptId } } : {}) },
      data: { isPreferred: false },
    });
  }

  return {
    async modelExists(ownerId, id) {
      return (await tx.aiModel.count({ where: { id, ownerId } })) > 0;
    },

    providerExists: (ownerId, providerId) => providerExists(tx, ownerId, providerId),

    async create(ownerId, data) {
      if (data.isPreferred) await clearPreferred(ownerId);
      return tx.aiModel.create({ data: { ...data, ownerId } });
    },

    /** Updates the actor's model; returns the updated record, or null when no model matched. */
    async update(ownerId, id, data) {
      if (data.isPreferred) await clearPreferred(ownerId, id);
      const { count } = await tx.aiModel.updateMany({ where: { id, ownerId }, data });
      return count === 0 ? null : tx.aiModel.findFirst({ where: { id, ownerId } });
    },
  };
}

/**
 * AI Models persistence (architecture §5.4, §6.4). Every query is scoped by
 * `ownerId`; records leave here as Prisma records and are mapped to DTOs by
 * the service. Sort fields come from the contract's allow-list only.
 *
 * @param {ReturnType<typeof import('@devpilot/database').createDbClient>} db
 */
export function createAiModelRepository(db) {
  return {
    /**
     * @param {string} ownerId
     * @param {{ page: number, pageSize: number, q?: string, providerId?: string, isPreferred?: boolean,
     *   sortBy: 'name'|'createdAt'|'updatedAt', sortOrder: 'asc'|'desc' }} query
     */
    async list(ownerId, query) {
      const { page, pageSize, sortBy, sortOrder } = query;
      const where = listWhere(ownerId, query);
      const [items, totalItems] = await db.$transaction([
        db.aiModel.findMany({
          where,
          // `id` breaks ties, so pages never overlap or skip records.
          orderBy: [{ [sortBy]: sortOrder }, { id: sortOrder }],
          skip: (page - 1) * pageSize,
          take: pageSize,
        }),
        db.aiModel.count({ where }),
      ]);
      return { items, totalItems };
    },

    findById(ownerId, id) {
      return db.aiModel.findFirst({ where: { id, ownerId } });
    },

    providerExists: (ownerId, providerId) => providerExists(db, ownerId, providerId),

    /** Runs `work` with the transaction-scoped writes in one transaction. */
    transaction(work) {
      return db.$transaction((tx) => work(transactionRepository(tx)));
    },
  };
}
