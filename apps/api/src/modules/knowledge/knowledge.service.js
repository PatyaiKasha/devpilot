import { isUuid } from '../../common/ids.js';

import { documentAlreadyArchived, documentNotFound, projectArchived, projectNotFound } from './knowledge.errors.js';
import { toKnowledgeDocumentDto } from './knowledge.mapper.js';

/**
 * Knowledge use cases (architecture §6.6). Inputs are already parsed by the
 * contract schemas (trimmed, defaults applied, no `scope`); the service
 * enforces the reference and lifecycle rules and returns DTOs.
 *
 * - A referenced project must be the actor's (`404 PROJECT_NOT_FOUND`, also
 *   for a malformed ID) and active (`422 PROJECT_ARCHIVED`).
 * - `scope` follows `projectId`: moving a document between a project and
 *   the global documents is a `projectId` change.
 * - Archive only, no delete (contract §8.7). Archived documents cannot be
 *   edited or re-archived (`409 ALREADY_ARCHIVED`, G-07); the archive is
 *   conditional on `archivedAt IS NULL`, so it never rewrites timestamps.
 *
 * @param {{ repository: ReturnType<typeof import('./knowledge.repository.js').createKnowledgeRepository>,
 *   now?: () => Date }} deps
 */
export function createKnowledgeService({ repository, now = () => new Date() }) {
  /** The document, or 404 for a malformed, unknown or foreign ID. */
  async function findOrThrow(actor, documentId) {
    if (!isUuid(documentId)) throw documentNotFound();
    const document = await repository.findById(actor.id, documentId);
    if (!document) throw documentNotFound();
    return document;
  }

  /** Locks the referenced project for the transaction, or throws its reference error. */
  async function requireActiveProject(repo, actor, projectId) {
    if (!isUuid(projectId)) throw projectNotFound();
    const project = await repo.lockProject(actor.id, projectId);
    if (!project) throw projectNotFound();
    if (project.status !== 'active') throw projectArchived();
  }

  return {
    /** A `projectId` filter must name one of the actor's projects; archived ones are fine. */
    async listDocuments(actor, query) {
      const { projectId } = query;
      if (typeof projectId === 'string') {
        if (!isUuid(projectId) || !(await repository.projectExists(actor.id, projectId))) {
          throw projectNotFound();
        }
      }
      const { items, totalItems } = await repository.list(actor.id, query);
      return { items: items.map(toKnowledgeDocumentDto), totalItems };
    },

    createDocument(actor, input) {
      return repository.transaction(async (repo) => {
        if (input.projectId !== null) await requireActiveProject(repo, actor, input.projectId);
        return toKnowledgeDocumentDto(await repo.create(actor.id, input));
      });
    },

    async getDocumentById(actor, documentId) {
      return toKnowledgeDocumentDto(await findOrThrow(actor, documentId));
    },

    /**
     * PATCH: non-archived documents only (G-07). A changed `projectId` must
     * reference an active project; keeping the current one, even if that
     * project was archived since, is not a new reference.
     */
    async updateDocument(actor, documentId, input) {
      if (!isUuid(documentId)) throw documentNotFound();
      return repository.transaction(async (repo) => {
        const document = await repo.lockDocument(actor.id, documentId);
        if (!document) throw documentNotFound();
        if (document.archivedAt) throw documentAlreadyArchived();
        if (input.projectId !== undefined && input.projectId !== null && input.projectId !== document.projectId) {
          await requireActiveProject(repo, actor, input.projectId);
        }
        return toKnowledgeDocumentDto(await repo.update(documentId, input));
      });
    },

    async archiveDocument(actor, documentId) {
      if (!isUuid(documentId)) throw documentNotFound();
      const updated = await repository.updateWhereActive(actor.id, documentId, { archivedAt: now() });
      if (updated) return toKnowledgeDocumentDto(updated);
      await findOrThrow(actor, documentId);
      throw documentAlreadyArchived();
    },
  };
}
