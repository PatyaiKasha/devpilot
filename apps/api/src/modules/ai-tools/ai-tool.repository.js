/**
 * AI Tools persistence (architecture §5.4, §6.3). Every query is scoped by
 * `ownerId`; records leave here as Prisma records and are mapped to DTOs by
 * the service. Sort fields come from the contract's allow-list only.
 *
 * @param {ReturnType<typeof import('@devpilot/database').createDbClient>} db
 */
export function createAiToolRepository(db) {
  return {
    /**
     * @param {string} ownerId
     * @param {{ page: number, pageSize: number, q?: string, category?: string, isEnabled?: boolean,
     *   sortBy: 'name'|'createdAt'|'updatedAt', sortOrder: 'asc'|'desc' }} query
     */
    async list(ownerId, { page, pageSize, q, category, isEnabled, sortBy, sortOrder }) {
      const where = {
        ownerId,
        ...(category === undefined ? {} : { category }),
        ...(isEnabled === undefined ? {} : { isEnabled }),
        ...(q
          ? {
              OR: [
                { name: { contains: q, mode: 'insensitive' } },
                { description: { contains: q, mode: 'insensitive' } },
              ],
            }
          : {}),
      };
      const [items, totalItems] = await db.$transaction([
        db.aiTool.findMany({
          where,
          // `id` breaks ties, so pages never overlap or skip records.
          orderBy: [{ [sortBy]: sortOrder }, { id: sortOrder }],
          skip: (page - 1) * pageSize,
          take: pageSize,
        }),
        db.aiTool.count({ where }),
      ]);
      return { items, totalItems };
    },

    findById(ownerId, id) {
      return db.aiTool.findFirst({ where: { id, ownerId } });
    },

    create(ownerId, data) {
      return db.aiTool.create({ data: { ...data, ownerId } });
    },

    /**
     * Updates the actor's tool; returns the updated record, or null when no
     * tool matched. One transaction, so the record returned is the one written.
     */
    update(ownerId, id, data) {
      return db.$transaction(async (tx) => {
        const { count } = await tx.aiTool.updateMany({ where: { id, ownerId }, data });
        return count === 0 ? null : tx.aiTool.findFirst({ where: { id, ownerId } });
      });
    },
  };
}
