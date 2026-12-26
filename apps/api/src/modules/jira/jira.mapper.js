import { JIRA_IMPORT_LIMITS, STRING_ARRAY_LIMITS, TASK_LIMITS } from '@devpilot/contracts';

import { adfToMarkdown } from './adf-to-markdown.js';

const DEFAULT_PRIORITY = 'medium';

/** The names of Jira's own priority schemes. A site can rename them or add others. */
const PRIORITIES = new Map(
  Object.entries({
    urgent: ['highest', 'blocker', 'critical', 'urgent'],
    high: ['high', 'major'],
    medium: ['medium', 'normal'],
    low: ['low', 'lowest', 'minor', 'trivial'],
  }).flatMap(([priority, names]) => names.map((name) => [name, priority])),
);

/** At most `max` characters, with `…` at the end when cut, and never half of an emoji. */
function cut(text, max) {
  if (text.length <= max) return text;
  return `${text.slice(0, max - 1).replace(/[\uD800-\uDBFF]$/, '')}…`;
}

function note(code, details = []) {
  return {
    code,
    details: details.slice(0, JIRA_IMPORT_LIMITS.NOTE_DETAILS_MAX).map((text) => cut(text, JIRA_IMPORT_LIMITS.NOTE_DETAIL_MAX)),
  };
}

/** The form separates labels with commas, so one that contains a comma cannot be kept. */
const fits = (label) => label.length <= STRING_ARRAY_LIMITS.MAX_ITEM_LENGTH && !label.includes(',');

/**
 * A Jira issue → the values of the form of a new task, and notes about what
 * was changed or left out (contract §7.11).
 *
 * @param {Awaited<ReturnType<ReturnType<typeof import('./jira.client.js').createJiraClient>['getIssue']>>} issue
 * @param {string} site The address of the configured site: the link never comes from the answer.
 */
export function toJiraImport(issue, site) {
  const notes = [];

  if (issue.summary.length > TASK_LIMITS.TITLE_MAX) notes.push(note('title_cut'));

  const { markdown, leftOut } = issue.description ? adfToMarkdown(issue.description) : { markdown: '', leftOut: [] };
  if (markdown.length > TASK_LIMITS.DESCRIPTION_MAX) notes.push(note('description_cut'));
  if (leftOut.length > 0) notes.push(note('description_incomplete', leftOut));

  const priorityName = issue.priority?.name.trim() ?? '';
  const priority = PRIORITIES.get(priorityName.toLowerCase());
  if (priorityName !== '' && !priority) notes.push(note('priority_unknown', [priorityName]));

  const jiraLabels = [...new Set((issue.labels ?? []).map((label) => label.trim()).filter(Boolean))];
  const labels = jiraLabels.filter(fits).slice(0, STRING_ARRAY_LIMITS.MAX_ITEMS);
  const labelsLeftOut = jiraLabels.filter((label) => !labels.includes(label));
  if (labelsLeftOut.length > 0) notes.push(note('labels_left_out', labelsLeftOut));

  return {
    task: {
      title: cut(issue.summary, TASK_LIMITS.TITLE_MAX),
      description: cut(markdown, TASK_LIMITS.DESCRIPTION_MAX) || null,
      priority: priority ?? DEFAULT_PRIORITY,
      dueDate: issue.duedate ?? null,
      labels,
      jiraUrl: `${site}/browse/${issue.key}`,
    },
    notes,
  };
}
