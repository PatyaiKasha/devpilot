// Project form values (strings, as the inputs hold them) ↔ the contract's
// create and update payloads (contract §7.1, §9). Validation uses the shared
// input schemas, so the form accepts exactly what the API accepts; the
// messages are written here, field by field, instead of Zod's own text.
import { createProjectInputSchema, EXECUTION_LIMITS, MAX_URL_LENGTH, PROJECT_LIMITS, STRING_ARRAY_LIMITS } from '@devpilot/contracts';

export const PROJECT_FIELDS = Object.freeze(['name', 'description', 'techStack', 'repositoryUrl', 'localPath', 'instructions']);

export const EMPTY_FORM_VALUES = Object.freeze({
  name: '',
  description: '',
  techStack: '',
  repositoryUrl: '',
  localPath: '',
  instructions: '',
});

const FIELD_MESSAGES = {
  name: {
    too_small: 'Enter a project name.',
    too_big: `Use at most ${PROJECT_LIMITS.NAME_MAX} characters.`,
  },
  description: { too_big: `Use at most ${PROJECT_LIMITS.DESCRIPTION_MAX.toLocaleString('en-US')} characters.` },
  repositoryUrl: {
    too_big: `Use at most ${MAX_URL_LENGTH.toLocaleString('en-US')} characters.`,
    default: 'Enter a full http:// or https:// address.',
  },
  localPath: {
    too_big: `Use at most ${EXECUTION_LIMITS.PATH_MAX.toLocaleString('en-US')} characters.`,
    default: 'Enter a full path that starts with / and has no “..” parts.',
  },
  instructions: { too_big: `Use at most ${PROJECT_LIMITS.INSTRUCTIONS_MAX.toLocaleString('en-US')} characters.` },
  techStack: {
    default: `List up to ${STRING_ARRAY_LIMITS.MAX_ITEMS} different technologies of at most ${STRING_ARRAY_LIMITS.MAX_ITEM_LENGTH} characters each.`,
  },
};

const GENERIC_MESSAGE = 'This value is not valid.';

/** The form's message for a field and an issue code (Zod's on the client, the API's `details[].code`). */
export function fieldMessage(field, code) {
  const messages = FIELD_MESSAGES[field] ?? {};
  return messages[code] ?? messages.default ?? GENERIC_MESSAGE;
}

/** Comma-separated text → techStack items; blank items are dropped, the API trims the rest. */
export function splitTechStack(text) {
  return text
    .split(',')
    .map((item) => item.trim())
    .filter((item) => item !== '');
}

/** Form values for an existing project: nulls become empty inputs. */
export function projectToFormValues(project) {
  return {
    name: project.name,
    description: project.description ?? '',
    techStack: project.techStack.join(', '),
    repositoryUrl: project.repositoryUrl ?? '',
    localPath: project.localPath ?? '',
    instructions: project.instructions ?? '',
  };
}

function toRawInput(values) {
  return {
    name: values.name,
    description: values.description,
    techStack: splitTechStack(values.techStack),
    repositoryUrl: values.repositoryUrl,
    localPath: values.localPath,
    instructions: values.instructions,
  };
}

/** `{ field: message }` from Zod issues or API `details[]` (`field` is a dotted path). */
export function fieldErrorsFrom(issues) {
  const errors = {};
  for (const issue of issues) {
    const field = String(issue.path?.[0] ?? issue.field?.split('.')[0] ?? '');
    if (!PROJECT_FIELDS.includes(field) || errors[field]) continue;
    errors[field] = fieldMessage(field, issue.code);
  }
  return errors;
}

/**
 * Validates form values with the contract's create schema.
 * Returns `{ input }` (the normalized payload: trimmed, empty text as null)
 * or `{ errors }` (`{ field: message }`).
 */
export function validateProjectForm(values) {
  const parsed = createProjectInputSchema.safeParse(toRawInput(values));
  if (parsed.success) return { input: parsed.data };
  const errors = fieldErrorsFrom(parsed.error.issues);
  // Every issue belongs to a field of the form; keep a message if one does not.
  return { errors: Object.keys(errors).length > 0 ? errors : { name: GENERIC_MESSAGE } };
}

function sameValue(a, b) {
  return Array.isArray(a) ? a.length === b.length && a.every((item, index) => item === b[index]) : a === b;
}

/** The PATCH payload: only the fields of `input` that differ from `project` (contract §9). */
export function changedFields(project, input) {
  return Object.fromEntries(PROJECT_FIELDS.filter((field) => !sameValue(project[field], input[field])).map((field) => [field, input[field]]));
}
