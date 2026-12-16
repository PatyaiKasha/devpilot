/**
 * Persistence record → AI Provider DTO (contract §7.4, architecture §8.5).
 * Field by field, so `ownerId` and any future column never reach a client.
 *
 * @param {{ id: string, name: string, websiteUrl: string | null, notes: string | null,
 *   createdAt: Date, updatedAt: Date }} record
 */
export function toAiProviderDto(record) {
  return {
    id: record.id,
    name: record.name,
    websiteUrl: record.websiteUrl,
    notes: record.notes,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  };
}
