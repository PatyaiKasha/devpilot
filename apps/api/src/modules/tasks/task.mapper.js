/**
 * Persistence record → Task DTO (contract §7.2, architecture §8.5).
 * Field by field, so `ownerId` and any future column never reach a client.
 * `dueDate` is a `DATE` that Prisma reads as UTC midnight: the first ten
 * characters of its ISO form are the calendar date, whatever the local zone.
 *
 * @param {{ id: string, projectId: string | null, title: string, description: string | null,
 *   status: string, priority: string, dueDate: Date | null, labels: string[], jiraUrl: string | null, position: number,
 *   createdAt: Date, updatedAt: Date, archivedAt: Date | null }} record
 */
export function toTaskDto(record) {
  return {
    id: record.id,
    projectId: record.projectId,
    title: record.title,
    description: record.description,
    status: record.status,
    priority: record.priority,
    dueDate: record.dueDate ? record.dueDate.toISOString().slice(0, 10) : null,
    labels: [...record.labels],
    jiraUrl: record.jiraUrl,
    position: record.position,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
    archivedAt: record.archivedAt ? record.archivedAt.toISOString() : null,
  };
}

/** `YYYY-MM-DD` → the UTC-midnight `Date` Prisma stores in a `DATE` column. */
export function toDbDate(dateOnly) {
  return new Date(`${dateOnly}T00:00:00.000Z`);
}

/**
 * Parsed create/PATCH input → persistence data. Only `dueDate` changes form;
 * omitted fields stay omitted, so a PATCH leaves them unchanged.
 *
 * @param {Record<string, unknown> & { dueDate?: string | null }} input
 */
export function toTaskData(input) {
  if (input.dueDate === undefined) return { ...input };
  return { ...input, dueDate: input.dueDate === null ? null : toDbDate(input.dueDate) };
}
