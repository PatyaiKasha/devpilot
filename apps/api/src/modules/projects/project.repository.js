/**
 * Projects persistence (architecture §5.4). Every query is scoped by
 * `ownerId`; records leave here as Prisma records and are mapped to DTOs by
 * the service. Sort fields come from the contract's allow-list only.
 *
 * @param {ReturnType<typeof import('@devpilot/database').createDbClient>} db
 */
export function createProjectRepository(db) {
  return {
    /**
     * @param {string} ownerId
     * @param {{ page: number, pageSize: number, status: 'active'|'archived'|'all',
     *   q?: string, sortBy: 'name'|'createdAt'|'updatedAt', sortOrder: 'asc'|'desc' }} query
     */
    async list(ownerId, { page, pageSize, status, q, sortBy, sortOrder }) {
      const where = {
        ownerId,
        ...(status === 'all' ? {} : { status }),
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
        db.project.findMany({
          where,
          // `id` breaks ties, so pages never overlap or skip records.
          orderBy: [{ [sortBy]: sortOrder }, { id: sortOrder }],
          skip: (page - 1) * pageSize,
          take: pageSize,
        }),
        db.project.count({ where }),
      ]);
      return { items, totalItems };
    },

    findById(ownerId, id) {
      return db.project.findFirst({ where: { id, ownerId } });
    },

    create(ownerId, data) {
      return db.project.create({ data: { ...data, ownerId, status: 'active', archivedAt: null } });
    },

    /**
     * Updates the project only while it has `status`; returns the updated
     * record, or null when no project matched (unknown, or another status).
     * One transaction: the row stays locked from the update to the read, so
     * the record returned is the one this call wrote.
     */
    updateWhereStatus(ownerId, id, status, data) {
      return db.$transaction(async (tx) => {
        const { count } = await tx.project.updateMany({ where: { id, ownerId, status }, data });
        return count === 0 ? null : tx.project.findFirst({ where: { id, ownerId } });
      });
    },
  };
}
