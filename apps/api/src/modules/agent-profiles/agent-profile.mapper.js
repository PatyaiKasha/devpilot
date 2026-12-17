/**
 * Persistence record (with its join rows) → Agent Profile DTO (contract §7.6,
 * architecture §8.5). Field by field, so `ownerId` and any future column never
 * reach a client. `projectIds` and `knowledgeDocumentIds` come from the join
 * tables, which have no order column: the repository reads them in ascending
 * ID order, so a response is stable.
 *
 * @param {{ id: string, name: string, description: string | null, role: string, instructions: string,
 *   preferredToolId: string | null, preferredModelId: string | null, capabilities: string[],
 *   isEnabled: boolean, createdAt: Date, updatedAt: Date,
 *   projects: { projectId: string }[], knowledgeDocuments: { knowledgeDocumentId: string }[] }} record
 */
export function toAgentProfileDto(record) {
  return {
    id: record.id,
    name: record.name,
    description: record.description,
    role: record.role,
    instructions: record.instructions,
    preferredToolId: record.preferredToolId,
    preferredModelId: record.preferredModelId,
    capabilities: record.capabilities,
    projectIds: record.projects.map((link) => link.projectId),
    knowledgeDocumentIds: record.knowledgeDocuments.map((link) => link.knowledgeDocumentId),
    isEnabled: record.isEnabled,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  };
}
