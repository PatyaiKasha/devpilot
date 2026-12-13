import { z } from 'zod';

/**
 * ISO 8601 UTC datetime with the `Z` designator, e.g. `2026-12-13T10:00:00.000Z`
 * (contract §3, §5). Offsets such as `+02:00` and date-only values are rejected.
 * Used for `createdAt`, `updatedAt`, `archivedAt`.
 */
export const dateTimeSchema = z.iso.datetime();

/**
 * Date-only calendar value `YYYY-MM-DD` (contract §5, §9), e.g. `dueDate`.
 * Must be a real calendar date (no `2026-02-30`). Never a timestamp: do not
 * convert it through local timezone offsets.
 */
export const dateOnlySchema = z.iso.date();
