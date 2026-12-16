// AI Tool form values (as the inputs hold them: strings, and a boolean for
// the checkbox) ↔ the contract's create and update payloads (contract §7.3,
// §9). Validation uses the shared input schema, so the form accepts exactly
// what the API accepts; the messages are written here, field by field.
import { AI_TOOL_LIMITS, createAiToolInputSchema } from '@devpilot/contracts';

export const AI_TOOL_FIELDS = Object.freeze(['name', 'category', 'websiteUrl', 'description', 'notes', 'isEnabled']);

/** Empty create form: no category chosen yet, enabled by default (contract §7.3). */
export function emptyAiToolFormValues() {
  return {
    name: '',
    category: '',
    websiteUrl: '',
    description: '',
    notes: '',
    isEnabled: createAiToolInputSchema.shape.isEnabled.parse(undefined),
  };
}

const characters = (max) => `Use at most ${max.toLocaleString('en-US')} characters.`;

const FIELD_MESSAGES = {
  name: { too_small: 'Enter a tool name.', too_big: characters(AI_TOOL_LIMITS.NAME_MAX) },
  category: { default: 'Choose a category.' },
  websiteUrl: { default: 'Enter a full web address starting with http:// or https://, or leave it empty.' },
  description: { too_big: characters(AI_TOOL_LIMITS.DESCRIPTION_MAX) },
  notes: { too_big: characters(AI_TOOL_LIMITS.NOTES_MAX) },
  isEnabled: { default: 'Choose whether the tool is enabled.' },
};

const GENERIC_MESSAGE = 'This value is not valid.';

/** The form's message for a field and an issue code (Zod's on the client, the API's `details[].code`). */
export function fieldMessage(field, code) {
  const messages = FIELD_MESSAGES[field] ?? {};
  return messages[code] ?? messages.default ?? GENERIC_MESSAGE;
}

/** Form values for an existing tool: nulls become empty inputs. */
export function aiToolToFormValues(tool) {
  return {
    name: tool.name,
    category: tool.category,
    websiteUrl: tool.websiteUrl ?? '',
    description: tool.description ?? '',
    notes: tool.notes ?? '',
    isEnabled: tool.isEnabled,
  };
}

function toRawInput(values) {
  return {
    name: values.name,
    // No category chosen: leave it out, so the schema reports it as missing.
    category: values.category === '' ? undefined : values.category,
    websiteUrl: values.websiteUrl,
    description: values.description,
    notes: values.notes,
    isEnabled: values.isEnabled,
  };
}

/** `{ field: message }` from Zod issues or API `details[]` (`field` is a dotted path). */
export function fieldErrorsFrom(issues) {
  const errors = {};
  for (const issue of issues) {
    const field = String(issue.path?.[0] ?? issue.field?.split('.')[0] ?? '');
    if (!AI_TOOL_FIELDS.includes(field) || errors[field]) continue;
    errors[field] = fieldMessage(field, issue.code);
  }
  return errors;
}

/**
 * Validates form values with the contract's create schema.
 * Returns `{ input }` (the normalized payload: trimmed, empty text as null)
 * or `{ errors }` (`{ field: message }`).
 */
export function validateAiToolForm(values) {
  const parsed = createAiToolInputSchema.safeParse(toRawInput(values));
  if (parsed.success) return { input: parsed.data };
  const errors = fieldErrorsFrom(parsed.error.issues);
  return { errors: Object.keys(errors).length > 0 ? errors : { name: GENERIC_MESSAGE } };
}

/** The PATCH payload: only the fields of `input` that differ from `tool` (contract §9). */
export function changedFields(tool, input) {
  return Object.fromEntries(
    AI_TOOL_FIELDS.filter((field) => tool[field] !== input[field]).map((field) => [field, input[field]]),
  );
}
