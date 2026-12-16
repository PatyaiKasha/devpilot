// Task form values (strings, as the inputs hold them) ↔ the contract's
// create and update payloads (contract §7.2, §9). Validation uses the shared
// input schema, so the form accepts exactly what the API accepts; the
// messages are written here, field by field, instead of Zod's own text.
import { createTaskInputSchema, STRING_ARRAY_LIMITS, TASK_LIMITS } from '@devpilot/contracts';

export const TASK_FIELDS = Object.freeze(['title', 'description', 'projectId', 'priority', 'dueDate', 'labels']);

/** Form value of "No project" (a global task). */
export const NO_PROJECT = '';

/** Empty create form; `projectId` preselects a project (a project's Tasks tab). */
export function emptyTaskFormValues({ projectId = null } = {}) {
  return {
    title: '',
    description: '',
    projectId: projectId ?? NO_PROJECT,
    priority: createTaskInputSchema.shape.priority.parse(undefined),
    dueDate: '',
    labels: '',
  };
}

const FIELD_MESSAGES = {
  title: {
    too_small: 'Enter a task title.',
    too_big: `Use at most ${TASK_LIMITS.TITLE_MAX} characters.`,
  },
  description: { too_big: `Use at most ${TASK_LIMITS.DESCRIPTION_MAX.toLocaleString('en-US')} characters.` },
  projectId: { default: 'Choose a project from the list, or No project.' },
  priority: { default: 'Choose a priority.' },
  dueDate: { default: 'Enter a date as YYYY-MM-DD, or leave it empty.' },
  labels: {
    default: `List up to ${STRING_ARRAY_LIMITS.MAX_ITEMS} different labels of at most ${STRING_ARRAY_LIMITS.MAX_ITEM_LENGTH} characters each.`,
  },
};

const GENERIC_MESSAGE = 'This value is not valid.';

/** The form's message for a field and an issue code (Zod's on the client, the API's `details[].code`). */
export function fieldMessage(field, code) {
  const messages = FIELD_MESSAGES[field] ?? {};
  return messages[code] ?? messages.default ?? GENERIC_MESSAGE;
}

/** Comma-separated text → labels; blank items are dropped, the API trims the rest. */
export function splitLabels(text) {
  return text
    .split(',')
    .map((item) => item.trim())
    .filter((item) => item !== '');
}

/** Form values for an existing task: nulls become empty inputs. */
export function taskToFormValues(task) {
  return {
    title: task.title,
    description: task.description ?? '',
    projectId: task.projectId ?? NO_PROJECT,
    priority: task.priority,
    dueDate: task.dueDate ?? '',
    labels: task.labels.join(', '),
  };
}

function toRawInput(values) {
  return {
    title: values.title,
    description: values.description,
    projectId: values.projectId === NO_PROJECT ? null : values.projectId,
    priority: values.priority,
    dueDate: values.dueDate === '' ? null : values.dueDate,
    labels: splitLabels(values.labels),
  };
}

/** `{ field: message }` from Zod issues or API `details[]` (`field` is a dotted path). */
export function fieldErrorsFrom(issues) {
  const errors = {};
  for (const issue of issues) {
    const field = String(issue.path?.[0] ?? issue.field?.split('.')[0] ?? '');
    if (!TASK_FIELDS.includes(field) || errors[field]) continue;
    errors[field] = fieldMessage(field, issue.code);
  }
  return errors;
}

/**
 * Validates form values with the contract's create schema.
 * Returns `{ input }` (the normalized payload: trimmed, empty text as null)
 * or `{ errors }` (`{ field: message }`).
 */
export function validateTaskForm(values) {
  const parsed = createTaskInputSchema.safeParse(toRawInput(values));
  if (parsed.success) return { input: parsed.data };
  const errors = fieldErrorsFrom(parsed.error.issues);
  return { errors: Object.keys(errors).length > 0 ? errors : { title: GENERIC_MESSAGE } };
}

function sameValue(a, b) {
  return Array.isArray(a) ? a.length === b.length && a.every((item, index) => item === b[index]) : a === b;
}

/** The PATCH payload: only the fields of `input` that differ from `task` (contract §9). */
export function changedFields(task, input) {
  return Object.fromEntries(
    TASK_FIELDS.filter((field) => !sameValue(task[field], input[field])).map((field) => [field, input[field]]),
  );
}
