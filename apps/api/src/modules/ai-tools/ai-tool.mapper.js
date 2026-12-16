/**
 * Persistence record → AI Tool DTO (contract §7.3, architecture §8.5).
 * Field by field, so `ownerId` and any future column never reach a client.
 *
 * @param {{ id: string, name: string, description: string | null, websiteUrl: string | null,
 *   category: string, notes: string | null, isEnabled: boolean, createdAt: Date, updatedAt: Date }} record
 */
export function toAiToolDto(record) {
  return {
    id: record.id,
    name: record.name,
    description: record.description,
    websiteUrl: record.websiteUrl,
    category: record.category,
    notes: record.notes,
    isEnabled: record.isEnabled,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  };
}
