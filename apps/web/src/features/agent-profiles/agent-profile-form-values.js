// Agent Profile form values (as the inputs hold them) ↔ the contract's create
// and update payloads (contract §7.6, §9). Validation uses the shared input
// schema, so the form accepts exactly what the API accepts; the messages are
// written here, field by field, instead of Zod's own text. API reference
// errors (`422 INVALID_REFERENCE`, G-08) name a field such as `projectIds.2`
// with the code `not_found` or `archived`; they are shown on that field.
import {
  AGENT_PROFILE_LIMITS,
  createAgentProfileInputSchema,
  REFERENCE_ARRAY_LIMITS,
  STRING_ARRAY_LIMITS,
} from '@devpilot/contracts';

export const AGENT_PROFILE_FIELDS = Object.freeze([
  'name',
  'role',
  'description',
  'instructions',
  'preferredToolId',
  'preferredModelId',
  'capabilities',
  'projectIds',
  'knowledgeDocumentIds',
  'isEnabled',
]);

const ARRAY_FIELDS = new Set(['projectIds', 'knowledgeDocumentIds']);

/** Form value of "no preferred tool / model". */
export const NO_PREFERENCE = '';

/** Empty create form. */
export function emptyAgentProfileFormValues() {
  return {
    name: '',
    role: '',
    description: '',
    instructions: '',
    preferredToolId: NO_PREFERENCE,
    preferredModelId: NO_PREFERENCE,
    capabilities: '',
    projectIds: [],
    knowledgeDocumentIds: [],
    isEnabled: true,
  };
}

const count = (value) => value.toLocaleString('en-US');

const FIELD_MESSAGES = {
  name: {
    too_small: 'Enter a profile name.',
    too_big: `Use at most ${AGENT_PROFILE_LIMITS.NAME_MAX} characters.`,
  },
  role: {
    too_small: 'Enter a role, for example: reviewer.',
    too_big: `Use at most ${AGENT_PROFILE_LIMITS.ROLE_MAX} characters.`,
  },
  description: { default: `Use at most ${count(AGENT_PROFILE_LIMITS.DESCRIPTION_MAX)} characters.` },
  instructions: {
    too_small: 'Write the instructions of this profile.',
    too_big: `Use at most ${count(AGENT_PROFILE_LIMITS.INSTRUCTIONS_MAX)} characters.`,
  },
  preferredToolId: {
    not_found: 'This tool no longer exists. Choose another one, or none.',
    default: 'Choose a tool from the list, or none.',
  },
  preferredModelId: {
    not_found: 'This model no longer exists. Choose another one, or none.',
    default: 'Choose a model from the list, or none.',
  },
  capabilities: {
    default: `List up to ${STRING_ARRAY_LIMITS.MAX_ITEMS} different capabilities of at most ${STRING_ARRAY_LIMITS.MAX_ITEM_LENGTH} characters each.`,
  },
  projectIds: {
    not_found: 'A selected project no longer exists. Clear it and try again.',
    archived: 'A selected project is archived. Clear it, or restore the project first.',
    default: `Choose at most ${REFERENCE_ARRAY_LIMITS.MAX_ITEMS} projects.`,
  },
  knowledgeDocumentIds: {
    not_found: 'A selected document no longer exists. Clear it and try again.',
    archived: 'A selected document is archived. Clear it to save.',
    default: `Choose at most ${REFERENCE_ARRAY_LIMITS.MAX_ITEMS} documents.`,
  },
};

const GENERIC_MESSAGE = 'This value is not valid.';

/** The form's message for a field and an issue code (Zod's on the client, the API's `details[].code`). */
export function fieldMessage(field, code) {
  const messages = FIELD_MESSAGES[field] ?? {};
  return messages[code] ?? messages.default ?? GENERIC_MESSAGE;
}

/** Comma-separated text → capabilities; blank items are dropped, the API trims the rest. */
export function splitList(text) {
  return text
    .split(',')
    .map((item) => item.trim())
    .filter((item) => item !== '');
}

/** Form values for an existing profile. */
export function profileToFormValues(profile) {
  return {
    name: profile.name,
    role: profile.role,
    description: profile.description ?? '',
    instructions: profile.instructions,
    preferredToolId: profile.preferredToolId ?? NO_PREFERENCE,
    preferredModelId: profile.preferredModelId ?? NO_PREFERENCE,
    capabilities: profile.capabilities.join(', '),
    projectIds: [...profile.projectIds],
    knowledgeDocumentIds: [...profile.knowledgeDocumentIds],
    isEnabled: profile.isEnabled,
  };
}

/**
 * Create-form values that start from an existing profile (a template). The
 * name is left empty, to be chosen, and the new profile starts enabled.
 * References that cannot be added (G-08) are dropped: `available` holds the
 * IDs that can be, `{ toolIds, modelIds, projectIds, knowledgeDocumentIds }`
 * as Sets.
 */
export function templateToFormValues(profile, available) {
  const values = profileToFormValues(profile);
  const keep = (id, ids) => (id !== NO_PREFERENCE && ids.has(id) ? id : NO_PREFERENCE);
  return {
    ...values,
    name: '',
    isEnabled: true,
    preferredToolId: keep(values.preferredToolId, available.toolIds),
    preferredModelId: keep(values.preferredModelId, available.modelIds),
    projectIds: values.projectIds.filter((id) => available.projectIds.has(id)),
    knowledgeDocumentIds: values.knowledgeDocumentIds.filter((id) => available.knowledgeDocumentIds.has(id)),
  };
}

function toRawInput(values) {
  return {
    name: values.name,
    role: values.role,
    description: values.description,
    instructions: values.instructions,
    preferredToolId: values.preferredToolId === NO_PREFERENCE ? null : values.preferredToolId,
    preferredModelId: values.preferredModelId === NO_PREFERENCE ? null : values.preferredModelId,
    capabilities: splitList(values.capabilities),
    projectIds: values.projectIds,
    knowledgeDocumentIds: values.knowledgeDocumentIds,
    isEnabled: values.isEnabled,
  };
}

/** `{ field: message }` from Zod issues or API `details[]` (`field` is a dotted path such as `projectIds.2`). */
export function fieldErrorsFrom(issues) {
  const errors = {};
  for (const issue of issues ?? []) {
    const field = String(issue.path?.[0] ?? issue.field?.split('.')[0] ?? '');
    if (!AGENT_PROFILE_FIELDS.includes(field) || errors[field]) continue;
    errors[field] = fieldMessage(field, issue.code);
  }
  return errors;
}

/**
 * The IDs an API reference error points at: `{ projectIds: [id…], … }`,
 * read from `details[].field` (`projectIds.2` is the third ID sent).
 */
export function invalidReferenceIds(details, input) {
  const ids = {};
  for (const detail of details ?? []) {
    const [field, index] = String(detail.field ?? '').split('.');
    if (!ARRAY_FIELDS.has(field) || index === undefined) continue;
    const id = input[field]?.[Number(index)];
    if (id !== undefined) (ids[field] ??= []).push(id);
  }
  return ids;
}

/**
 * Validates form values with the contract's create schema.
 * Returns `{ input }` (the normalized payload: trimmed, empty description
 * as null) or `{ errors }` (`{ field: message }`).
 */
export function validateAgentProfileForm(values) {
  const parsed = createAgentProfileInputSchema.safeParse(toRawInput(values));
  if (parsed.success) return { input: parsed.data };
  const errors = fieldErrorsFrom(parsed.error.issues);
  return { errors: Object.keys(errors).length > 0 ? errors : { name: GENERIC_MESSAGE } };
}

/**
 * Whether a field holds the same value. Capabilities keep their order;
 * reference arrays are sets (the API returns them in ID order, the form in
 * the order they were ticked).
 */
function sameValue(field, a, b) {
  if (!Array.isArray(a)) return a === b;
  if (a.length !== b.length) return false;
  if (ARRAY_FIELDS.has(field)) {
    const set = new Set(a);
    return b.every((item) => set.has(item));
  }
  return a.every((item, index) => item === b[index]);
}

/** Whether two form values differ (Save stays disabled until they do). */
export function formValuesChanged(initial, values) {
  return AGENT_PROFILE_FIELDS.some((field) => !sameValue(field, initial[field], values[field]));
}

/**
 * The PATCH payload: only the fields of `input` that differ from `profile`
 * (contract §9). A changed array is sent whole: it replaces the stored one
 * (contract §7.6).
 */
export function changedFields(profile, input) {
  return Object.fromEntries(
    AGENT_PROFILE_FIELDS.filter((field) => !sameValue(field, profile[field], input[field])).map((field) => [
      field,
      input[field],
    ]),
  );
}
