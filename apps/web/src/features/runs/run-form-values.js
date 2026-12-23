// New run form values (as the inputs hold them) → the contract's create
// payload (contract §8.10). Validation uses the shared input schema; the
// messages are written here, field by field. Every refusal of the API that
// is about one field is shown on that field.
import { createExecutionInputSchema, EXECUTION_LIMITS } from '@devpilot/contracts';

import { ERROR_CODE_MESSAGES, isApiError } from '../../api/index.js';

export const RUN_FIELDS = Object.freeze(['projectId', 'agentProfileId', 'taskId', 'prompt', 'timeoutMinutes']);

/** Form value of "nothing chosen". */
export const NONE = '';

const MINUTES_MIN = EXECUTION_LIMITS.TIMEOUT_SECONDS_MIN / 60;
const MINUTES_MAX = EXECUTION_LIMITS.TIMEOUT_SECONDS_MAX / 60;

export function emptyRunFormValues({ projectId, agentProfileId, taskId } = {}) {
  return {
    projectId: projectId ?? NONE,
    agentProfileId: agentProfileId ?? NONE,
    taskId: taskId ?? NONE,
    prompt: '',
    timeoutMinutes: String(EXECUTION_LIMITS.TIMEOUT_SECONDS_DEFAULT / 60),
  };
}

export const LOCAL_PATH_REQUIRED = 'This project has no local folder, so an agent cannot work in it.';

const FIELD_MESSAGES = {
  projectId: {
    too_small: 'Choose a project.',
    not_found: 'This project no longer exists. Choose another one.',
  },
  agentProfileId: {
    too_small: 'Choose an agent profile.',
    not_found: 'This profile no longer exists. Choose another one.',
  },
  taskId: {
    not_found: 'This task no longer exists. Choose another one, or none.',
    archived: 'This task is archived. Choose another one, or none.',
    other_project: 'This task belongs to another project. Choose another one, or none.',
  },
  prompt: {
    too_small: 'Write what the agent should do.',
    too_big: `Use at most ${EXECUTION_LIMITS.PROMPT_MAX.toLocaleString('en-US')} characters.`,
  },
  timeoutMinutes: { default: `Enter ${MINUTES_MIN} to ${MINUTES_MAX} whole minutes.` },
};

const GENERIC_MESSAGE = 'This value is not valid.';

/** `{ field: message }` from Zod issues or API `details[]`. */
export function fieldErrorsFrom(issues) {
  const errors = {};
  for (const issue of issues ?? []) {
    const name = String(issue.path?.[0] ?? issue.field ?? '');
    const field = name === 'timeoutSeconds' ? 'timeoutMinutes' : name;
    if (!RUN_FIELDS.includes(field) || errors[field]) continue;
    errors[field] = FIELD_MESSAGES[field][issue.code] ?? FIELD_MESSAGES[field].default ?? GENERIC_MESSAGE;
  }
  return errors;
}

/** `{ input }` (the payload) or `{ errors }` (`{ field: message }`). */
export function validateRunForm(values) {
  const errors = {};
  if (values.projectId === NONE) errors.projectId = FIELD_MESSAGES.projectId.too_small;
  if (values.agentProfileId === NONE) errors.agentProfileId = FIELD_MESSAGES.agentProfileId.too_small;
  if (!/^\d+$/.test(values.timeoutMinutes.trim())) errors.timeoutMinutes = FIELD_MESSAGES.timeoutMinutes.default;

  const parsed = createExecutionInputSchema.safeParse({
    projectId: values.projectId,
    agentProfileId: values.agentProfileId,
    taskId: values.taskId === NONE ? null : values.taskId,
    prompt: values.prompt,
    timeoutSeconds: Number(values.timeoutMinutes) * 60,
  });
  if (!parsed.success) Object.assign(errors, { ...fieldErrorsFrom(parsed.error.issues), ...errors });
  return Object.keys(errors).length > 0 ? { errors } : { input: parsed.data };
}

/** The refusals that name no field in `details[]`, by the field they are about. */
const CODE_FIELDS = Object.freeze({
  PROJECT_ARCHIVED: 'projectId',
  PROJECT_PATH_REQUIRED: 'projectId',
  AGENT_PROFILE_DISABLED: 'agentProfileId',
});

/** `{ field: message }` for a refused create, empty when the error is about no field. */
export function submitFieldErrors(error) {
  if (isApiError(error, 'VALIDATION_ERROR', 'INVALID_REFERENCE')) return fieldErrorsFrom(error.details);
  const field = isApiError(error) ? CODE_FIELDS[error.code] : undefined;
  if (!field) return {};
  return { [field]: error.code === 'PROJECT_PATH_REQUIRED' ? LOCAL_PATH_REQUIRED : ERROR_CODE_MESSAGES[error.code] };
}
