// Knowledge form values (strings, as the inputs hold them) ↔ the contract's
// create and update payloads (contract §7.7, §9). Validation uses the shared
// input schema, so the form accepts exactly what the API accepts; the
// messages are written here, field by field, instead of Zod's own text.
// `scope` is never sent: it follows `projectId` (contract §6).
import { createKnowledgeDocumentInputSchema, KNOWLEDGE_LIMITS, STRING_ARRAY_LIMITS } from '@devpilot/contracts';

export const KNOWLEDGE_FIELDS = Object.freeze(['title', 'projectId', 'category', 'tags', 'content']);

/** Form value of "Global" (no project). */
export const GLOBAL_SCOPE = '';

/** Empty create form; `projectId` preselects a project (a project's Knowledge tab). */
export function emptyKnowledgeFormValues({ projectId = null } = {}) {
  return {
    title: '',
    projectId: projectId ?? GLOBAL_SCOPE,
    category: 'notes',
    tags: '',
    content: '',
  };
}

const FIELD_MESSAGES = {
  title: {
    too_small: 'Enter a document title.',
    too_big: `Use at most ${KNOWLEDGE_LIMITS.TITLE_MAX} characters.`,
  },
  projectId: { default: 'Choose a project from the list, or Global.' },
  category: { default: 'Choose a category.' },
  tags: {
    default: `List up to ${STRING_ARRAY_LIMITS.MAX_ITEMS} different tags of at most ${STRING_ARRAY_LIMITS.MAX_ITEM_LENGTH} characters each.`,
  },
  content: {
    too_small: 'Write the document content.',
    too_big: `Use at most ${KNOWLEDGE_LIMITS.CONTENT_MAX.toLocaleString('en-US')} characters.`,
  },
};

const GENERIC_MESSAGE = 'This value is not valid.';

/** The form's message for a field and an issue code (Zod's on the client, the API's `details[].code`). */
export function fieldMessage(field, code) {
  const messages = FIELD_MESSAGES[field] ?? {};
  return messages[code] ?? messages.default ?? GENERIC_MESSAGE;
}

/** Comma-separated text → tags; blank items are dropped, the API trims the rest. */
export function splitTags(text) {
  return text
    .split(',')
    .map((item) => item.trim())
    .filter((item) => item !== '');
}

/** Form values for an existing document. */
export function documentToFormValues(document) {
  return {
    title: document.title,
    projectId: document.projectId ?? GLOBAL_SCOPE,
    category: document.category,
    tags: document.tags.join(', '),
    content: document.content,
  };
}

function toRawInput(values) {
  return {
    projectId: values.projectId === GLOBAL_SCOPE ? null : values.projectId,
    title: values.title,
    category: values.category,
    content: values.content,
    tags: splitTags(values.tags),
  };
}

/** `{ field: message }` from Zod issues or API `details[]` (`field` is a dotted path). */
export function fieldErrorsFrom(issues) {
  const errors = {};
  for (const issue of issues) {
    const field = String(issue.path?.[0] ?? issue.field?.split('.')[0] ?? '');
    if (!KNOWLEDGE_FIELDS.includes(field) || errors[field]) continue;
    errors[field] = fieldMessage(field, issue.code);
  }
  return errors;
}

/**
 * Validates form values with the contract's create schema.
 * Returns `{ input }` (the normalized payload: trimmed) or `{ errors }`
 * (`{ field: message }`).
 */
export function validateKnowledgeForm(values) {
  const parsed = createKnowledgeDocumentInputSchema.safeParse(toRawInput(values));
  if (parsed.success) return { input: parsed.data };
  const errors = fieldErrorsFrom(parsed.error.issues);
  return { errors: Object.keys(errors).length > 0 ? errors : { title: GENERIC_MESSAGE } };
}

function sameValue(a, b) {
  return Array.isArray(a) ? a.length === b.length && a.every((item, index) => item === b[index]) : a === b;
}

/** The PATCH payload: only the fields of `input` that differ from `document` (contract §9). */
export function changedFields(document, input) {
  return Object.fromEntries(
    KNOWLEDGE_FIELDS.filter((field) => !sameValue(document[field], input[field])).map((field) => [
      field,
      input[field],
    ]),
  );
}
