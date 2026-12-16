/**
 * AI Providers persistence (architecture §5.4, §6.4). Every query is scoped
 * by `ownerId`; records leave here as Prisma records and are mapped to DTOs
 * by the service. Sort fields come from the contract's allow-list only.
 *
 * @param {ReturnType<typeof import('@devpilot/database').createDbClient>} db
 */
export function createAiProviderRepository(db) {
  return {
    /**
     * @param {string} ownerId
     * @param {{ page: number, pageSize: number, q?: string,
     *   sortBy: 'name'|'createdAt'|'updatedAt', sortOrder: 'asc'|'desc' }} query
     */
    async list(ownerId, { page, pageSize, q, sortBy, sortOrder }) {
      const where = { ownerId, ...(q ? { name: { contains: q, mode: 'insensitive' } } : {}) };
      const [items, totalItems] = await db.$transaction([
        db.aiProvider.findMany({
          where,
          // `id` breaks ties, so pages never overlap or skip records.
          orderBy: [{ [sortBy]: sortOrder }, { id: sortOrder }],
          skip: (page - 1) * pageSize,
          take: pageSize,
        }),
        db.aiProvider.count({ where }),
      ]);
      return { items, totalItems };
    },

    create(ownerId, data) {
      return db.aiProvider.create({ data: { ...data, ownerId } });
    },

    /**
     * Updates the actor's provider; returns the updated record, or null when
     * no provider matched. One transaction, so the record returned is the one written.
     */
    update(ownerId, id, data) {
      return db.$transaction(async (tx) => {
        const { count } = await tx.aiProvider.updateMany({ where: { id, ownerId }, data });
        return count === 0 ? null : tx.aiProvider.findFirst({ where: { id, ownerId } });
      });
    },
  };
}
