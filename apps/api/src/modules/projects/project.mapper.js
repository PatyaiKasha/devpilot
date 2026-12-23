/**
 * Persistence record → Project DTO (contract §7.1, architecture §8.5).
 * Field by field, so `ownerId` and any future column never reach a client.
 *
 * @param {{ id: string, name: string, description: string | null, status: string,
 *   techStack: string[], repositoryUrl: string | null, localPath: string | null, instructions: string | null,
 *   createdAt: Date, updatedAt: Date, archivedAt: Date | null }} record
 */
export function toProjectDto(record) {
  return {
    id: record.id,
    name: record.name,
    description: record.description,
    status: record.status,
    techStack: [...record.techStack],
    repositoryUrl: record.repositoryUrl,
    localPath: record.localPath,
    instructions: record.instructions,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
    archivedAt: record.archivedAt ? record.archivedAt.toISOString() : null,
  };
}
