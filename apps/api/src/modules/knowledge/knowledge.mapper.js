import { deriveKnowledgeScope } from '@devpilot/contracts';

/**
 * Persistence record → Knowledge document DTO (contract §7.7, architecture
 * §8.5). Field by field, so `ownerId` and any future column never reach a
 * client. `scope` is derived from `projectId`, never stored (contract §6).
 *
 * @param {{ id: string, projectId: string | null, title: string, category: string,
 *   content: string, tags: string[], createdAt: Date, updatedAt: Date, archivedAt: Date | null }} record
 */
export function toKnowledgeDocumentDto(record) {
  return {
    id: record.id,
    projectId: record.projectId,
    scope: deriveKnowledgeScope(record.projectId),
    title: record.title,
    category: record.category,
    content: record.content,
    tags: [...record.tags],
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
    archivedAt: record.archivedAt ? record.archivedAt.toISOString() : null,
  };
}
