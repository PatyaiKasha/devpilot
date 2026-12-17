/**
 * The join rows of a profile, in ascending ID order: the join tables have no
 * order column, so this is what makes `projectIds` and `knowledgeDocumentIds`
 * stable from one read to the next.
 */
const INCLUDE_REFERENCES = Object.freeze({
  projects: { select: { projectId: true }, orderBy: { projectId: 'asc' } },
  knowledgeDocuments: { select: { knowledgeDocumentId: true }, orderBy: { knowledgeDocumentId: 'asc' } },
});

/**
 * `GET /agent-profiles` filters → Prisma `where` (contract §8.6, G-11, G-17,
 * G-20). `role` is an exact, case-sensitive match; `q` is the substring
 * search, over name, role and description.
 */
function listWhere(ownerId, { q, isEnabled, role }) {
  return {
    ownerId,
    ...(isEnabled === undefined ? {} : { isEnabled }),
    ...(role === undefined ? {} : { role }),
    ...(q
      ? {
          OR: [
            { name: { contains: q, mode: 'insensitive' } },
            { role: { contains: q, mode: 'insensitive' } },
            { description: { contains: q, mode: 'insensitive' } },
          ],
        }
      : {}),
  };
}

/** Scalar columns of a create or update payload; the reference arrays go to the join tables. */
function scalarData(data) {
  const scalars = { ...data };
  delete scalars.projectIds;
  delete scalars.knowledgeDocumentIds;
  return scalars;
}

const projectLinks = (ids) => ids.map((projectId) => ({ projectId }));
const documentLinks = (ids) => ids.map((knowledgeDocumentId) => ({ knowledgeDocumentId }));

/**
 * Writes that run inside one transaction (`tx`). Referenced projects and
 * documents are read `FOR SHARE`: archiving one waits until this transaction
 * ends, so a profile never gains a reference to a record archived meanwhile
 * (G-08). Tools and models need no lock: they cannot be deleted or archived
 * in v1 (contract §8.3, §8.5).
 */
function transactionRepository(tx) {
  return {
    /** The actor's profile, locked for update until the transaction ends, with its references; or null. */
    async lockProfile(ownerId, id) {
      const rows = await tx.$queryRaw`
        SELECT id FROM agent_profiles
        WHERE id = ${id}::uuid AND owner_id = ${ownerId}::uuid
        FOR UPDATE`;
      return rows.length === 0
        ? null
        : tx.agentProfile.findFirst({ where: { id, ownerId }, include: INCLUDE_REFERENCES });
    },

    async toolExists(ownerId, id) {
      return (await tx.aiTool.count({ where: { id, ownerId } })) > 0;
    },

    async modelExists(ownerId, id) {
      return (await tx.aiModel.count({ where: { id, ownerId } })) > 0;
    },

    /**
     * The actor's projects among `ids` (well-formed UUIDs), share-locked.
     *
     * @returns {Promise<{ id: string, archived: boolean }[]>}
     */
    lockProjects(ownerId, ids) {
      if (ids.length === 0) return Promise.resolve([]);
      return tx.$queryRaw`
        SELECT id::text AS id, (status <> 'active') AS archived FROM projects
        WHERE id = ANY(${ids}::uuid[]) AND owner_id = ${ownerId}::uuid
        FOR SHARE`;
    },

    /**
     * The actor's knowledge documents among `ids` (well-formed UUIDs), share-locked.
     *
     * @returns {Promise<{ id: string, archived: boolean }[]>}
     */
    lockDocuments(ownerId, ids) {
      if (ids.length === 0) return Promise.resolve([]);
      return tx.$queryRaw`
        SELECT id::text AS id, (archived_at IS NOT NULL) AS archived FROM knowledge_documents
        WHERE id = ANY(${ids}::uuid[]) AND owner_id = ${ownerId}::uuid
        FOR SHARE`;
    },

    /**
     * Serializes generated copy names per owner until the transaction ends,
     * so two concurrent duplicates never pick the same name.
     */
    async lockCopyNames(ownerId) {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`agent_profiles.copy_name:${ownerId}`}, 0))`;
    },

    /** The actor's profile names that contain `fragment` (exact case). */
    async namesContaining(ownerId, fragment) {
      const rows = await tx.agentProfile.findMany({
        where: { ownerId, name: { contains: fragment } },
        select: { name: true },
      });
      return rows.map((row) => row.name);
    },

    /** Creates the profile and its join rows. */
    create(ownerId, data) {
      return tx.agentProfile.create({
        data: {
          ...scalarData(data),
          ownerId,
          projects: { create: projectLinks(data.projectIds) },
          knowledgeDocuments: { create: documentLinks(data.knowledgeDocumentIds) },
        },
        include: INCLUDE_REFERENCES,
      });
    },

    /**
     * Updates a profile this transaction has locked (owner already checked).
     * A given array replaces the stored one as a whole (contract §7.6, §9);
     * an omitted one stays as it is.
     */
    update(id, data) {
      return tx.agentProfile.update({
        where: { id },
        data: {
          ...scalarData(data),
          ...(data.projectIds === undefined
            ? {}
            : { projects: { deleteMany: {}, create: projectLinks(data.projectIds) } }),
          ...(data.knowledgeDocumentIds === undefined
            ? {}
            : { knowledgeDocuments: { deleteMany: {}, create: documentLinks(data.knowledgeDocumentIds) } }),
        },
        include: INCLUDE_REFERENCES,
      });
    },
  };
}

/**
 * Agent Profiles persistence (architecture §5.4, §6.5). Every query is scoped
 * by `ownerId`; records leave here as Prisma records with their join rows and
 * are mapped to DTOs by the service. Sort fields come from the contract's
 * allow-list only.
 *
 * @param {ReturnType<typeof import('@devpilot/database').createDbClient>} db
 */
export function createAgentProfileRepository(db) {
  return {
    /**
     * One snapshot for the page and the count. `id` breaks ties, so pages
     * never overlap or skip records.
     *
     * @param {string} ownerId
     * @param {{ page: number, pageSize: number, q?: string, isEnabled?: boolean, role?: string,
     *   sortBy: 'name'|'createdAt'|'updatedAt', sortOrder: 'asc'|'desc' }} query
     */
    async list(ownerId, query) {
      const { page, pageSize, sortBy, sortOrder } = query;
      const where = listWhere(ownerId, query);
      const [items, totalItems] = await db.$transaction([
        db.agentProfile.findMany({
          where,
          include: INCLUDE_REFERENCES,
          orderBy: [{ [sortBy]: sortOrder }, { id: sortOrder }],
          skip: (page - 1) * pageSize,
          take: pageSize,
        }),
        db.agentProfile.count({ where }),
      ]);
      return { items, totalItems };
    },

    findById(ownerId, id) {
      return db.agentProfile.findFirst({ where: { id, ownerId }, include: INCLUDE_REFERENCES });
    },

    /** Runs `work` with the transaction-scoped reads and writes in one transaction. */
    transaction(work) {
      return db.$transaction((tx) => work(transactionRepository(tx)));
    },
  };
}
