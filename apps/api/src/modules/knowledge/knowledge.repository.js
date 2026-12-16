/**
 * `GET /knowledge` filters → Prisma `where` (contract §8.7, G-06, G-09).
 * Archived documents are never listed; `projectId: null` selects global
 * documents; `q` matches the title or the Markdown content (architecture §6.6).
 */
function listWhere(ownerId, { projectId, category, q }) {
  return {
    ownerId,
    archivedAt: null,
    ...(projectId === undefined ? {} : { projectId }),
    ...(category ? { category } : {}),
    ...(q
      ? {
          OR: [
            { title: { contains: q, mode: 'insensitive' } },
            { content: { contains: q, mode: 'insensitive' } },
          ],
        }
      : {}),
  };
}

/**
 * Writes that run inside one transaction (`tx`): row locks keep the checks
 * and the write consistent with concurrent archive and PATCH calls.
 */
function transactionRepository(tx) {
  return {
    /**
     * The actor's project with a share lock, or null. Archiving it waits
     * until this transaction ends, so a document is never added to a
     * project that is archived meanwhile.
     *
     * @returns {Promise<{ status: string } | null>}
     */
    async lockProject(ownerId, projectId) {
      const rows = await tx.$queryRaw`
        SELECT status FROM projects
        WHERE id = ${projectId}::uuid AND owner_id = ${ownerId}::uuid
        FOR SHARE`;
      return rows[0] ?? null;
    },

    /** The actor's document, locked for update until the transaction ends, or null. */
    async lockDocument(ownerId, id) {
      const rows = await tx.$queryRaw`
        SELECT id FROM knowledge_documents
        WHERE id = ${id}::uuid AND owner_id = ${ownerId}::uuid
        FOR UPDATE`;
      return rows.length === 0 ? null : tx.knowledgeDocument.findFirst({ where: { id, ownerId } });
    },

    create(ownerId, data) {
      return tx.knowledgeDocument.create({ data: { ...data, ownerId, archivedAt: null } });
    },

    /** Updates a document this transaction has locked (owner already checked). */
    update(id, data) {
      return tx.knowledgeDocument.update({ where: { id }, data });
    },
  };
}

/**
 * Knowledge persistence (architecture §5.4, §6.6). Every query is scoped by
 * `ownerId`; records leave here as Prisma records and are mapped to DTOs by
 * the service. Sort fields come from the contract's allow-list only.
 *
 * @param {ReturnType<typeof import('@devpilot/database').createDbClient>} db
 */
export function createKnowledgeRepository(db) {
  return {
    /**
     * One snapshot for the page and the count. `id` breaks ties, so pages
     * never overlap or skip records.
     *
     * @param {string} ownerId
     * @param {{ page: number, pageSize: number, projectId?: string | null, category?: string,
     *   q?: string, sortBy: 'title'|'createdAt'|'updatedAt', sortOrder: 'asc'|'desc' }} query
     */
    async list(ownerId, query) {
      const where = listWhere(ownerId, query);
      const { page, pageSize, sortBy, sortOrder } = query;
      const [items, totalItems] = await db.$transaction([
        db.knowledgeDocument.findMany({
          where,
          orderBy: [{ [sortBy]: sortOrder }, { id: sortOrder }],
          skip: (page - 1) * pageSize,
          take: pageSize,
        }),
        db.knowledgeDocument.count({ where }),
      ]);
      return { items, totalItems };
    },

    findById(ownerId, id) {
      return db.knowledgeDocument.findFirst({ where: { id, ownerId } });
    },

    /** Whether the actor has this project, active or archived (the list filter). */
    async projectExists(ownerId, projectId) {
      return (await db.project.count({ where: { id: projectId, ownerId } })) > 0;
    },

    /** Runs `work` with the transaction-scoped writes in one transaction. */
    transaction(work) {
      return db.$transaction((tx) => work(transactionRepository(tx)));
    },

    /**
     * Updates the document only while it is not archived; returns the
     * updated record, or null when none matched (unknown, or archived).
     */
    updateWhereActive(ownerId, id, data) {
      return db.$transaction(async (tx) => {
        const { count } = await tx.knowledgeDocument.updateMany({ where: { id, ownerId, archivedAt: null }, data });
        return count === 0 ? null : tx.knowledgeDocument.findFirst({ where: { id, ownerId } });
      });
    },
  };
}
