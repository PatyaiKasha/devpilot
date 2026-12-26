import { z } from 'zod';

import { successResponseSchema } from '../common/api-response.schema.js';
import { idSchema } from '../common/id.schema.js';
import { MAX_URL_LENGTH } from '../common/text.schema.js';

import { jiraUrlSchema, taskSchema } from './task.schema.js';

/** Limits of the notes of a Jira import (contract §7.11). Longer text is cut by the server. */
export const JIRA_IMPORT_LIMITS = Object.freeze({ NOTE_DETAILS_MAX: 20, NOTE_DETAIL_MAX: 100 });

/** What the import changed or left out, so that the form can say it (contract §7.11). */
export const JIRA_IMPORT_NOTE_CODES = Object.freeze([
  'title_cut',
  'description_cut',
  'description_incomplete',
  'priority_unknown',
  'labels_left_out',
]);

/** `GET /tasks/jira-import` query: an issue key, or a link to an issue of the configured site. */
export const jiraImportQuerySchema = z.strictObject({ issue: z.string().trim().min(1).max(MAX_URL_LENGTH) });

export const jiraImportNoteSchema = z.strictObject({
  code: z.enum(JIRA_IMPORT_NOTE_CODES),
  details: z.array(z.string().min(1).max(JIRA_IMPORT_LIMITS.NOTE_DETAIL_MAX)).max(JIRA_IMPORT_LIMITS.NOTE_DETAILS_MAX),
});

/** Values for the form of a new task, read from one Jira issue. Nothing is stored (contract §7.11, ADR-007). */
export const jiraImportSchema = z.strictObject({
  task: taskSchema
    .pick({ title: true, description: true, priority: true, dueDate: true, labels: true })
    .extend({ jiraUrl: jiraUrlSchema }),
  notes: z.array(jiraImportNoteSchema).max(JIRA_IMPORT_NOTE_CODES.length),
  existingTask: z.strictObject({ id: idSchema, title: z.string().min(1) }).nullable(),
});

/** `{ data: JiraImport }`: `GET /tasks/jira-import`. */
export const jiraImportResponseSchema = successResponseSchema(jiraImportSchema);
