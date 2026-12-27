// New run form values (as the inputs hold them) → the contract's create
// payload (contract §8.10). Validation uses the shared input schema; the
// messages are written here, field by field. Every refusal of the API that
// is about one field is shown on that field.
import { createExecutionInputSchema, EXECUTION_LIMITS } from '@devpilot/contracts';

import { ERROR_CODE_MESSAGES, isApiError } from '../../api/index.js';

import { sameAgents } from './run-agents.js';

/** In the order of the form: the first one with an error gets the focus. */
export const RUN_FIELDS = Object.freeze(['projectId', 'agentProfileId', 'agents', 'taskId', 'prompt', 'timeoutMinutes']);

/** Form value of "nothing chosen". */
export const NONE = '';

const MINUTES_MIN = EXECUTION_LIMITS.TIMEOUT_SECONDS_MIN / 60;
const MINUTES_MAX = EXECUTION_LIMITS.TIMEOUT_SECONDS_MAX / 60;

/** The time limit that a run with these added agents starts with. */
export function defaultMinutes(agents) {
  const { TIMEOUT_SECONDS_DEFAULT, ORCHESTRATED_TIMEOUT_SECONDS_DEFAULT } = EXECUTION_LIMITS;
  return String((agents.length > 0 ? ORCHESTRATED_TIMEOUT_SECONDS_DEFAULT : TIMEOUT_SECONDS_DEFAULT) / 60);
}

export function emptyRunFormValues({ projectId, agentProfileId, taskId, agents = [] } = {}) {
  return {
    projectId: projectId ?? NONE,
    agentProfileId: agentProfileId ?? NONE,
    agents,
    taskId: taskId ?? NONE,
    prompt: '',
    timeoutMinutes: defaultMinutes(agents),
  };
}

/** Whether the owner entered anything that would be lost. */
export function hasRunChanges(values, initialValues) {
  return RUN_FIELDS.some((field) =>
    field === 'agents' ? !sameAgents(values.agents, initialValues.agents) : values[field] !== initialValues[field],
  );
}

/** The API does not say which of the profiles it is, so this blames none of them. */
export const SOME_PROFILE_DISABLED =
  'The agent profile of the run or one of the other agents is disabled. Enable it, or choose without it.';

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
  agents: {
    not_found: 'An added agent no longer exists. Untick it.',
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
    // `agents.0.agentProfileId` is about the field `agents`.
    const name = String(issue.path?.[0] ?? issue.field ?? '').split('.', 1)[0];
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
    agents: values.agents,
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

/** The added agents (`agents` of the sent input) that the API does not know, as profile IDs. */
export function refusedAgentIds(error, agents) {
  if (!isApiError(error, 'INVALID_REFERENCE')) return [];
  const indexes = (error.details ?? []).map(({ field }) => /^agents\.(\d+)\./.exec(field)?.[1]);
  return agents.filter((_agent, index) => indexes.includes(String(index))).map((agent) => agent.agentProfileId);
}

/** `{ field: message }` for a refused create with these added agents, empty when the error is about no field. */
export function submitFieldErrors(error, agents = []) {
  if (agents.length > 0 && isApiError(error, 'AGENT_PROFILE_DISABLED')) {
    return { agentProfileId: SOME_PROFILE_DISABLED, agents: SOME_PROFILE_DISABLED };
  }
  if (isApiError(error, 'VALIDATION_ERROR', 'INVALID_REFERENCE')) return fieldErrorsFrom(error.details);
  const field = isApiError(error) ? CODE_FIELDS[error.code] : undefined;
  if (!field) return {};
  return { [field]: error.code === 'PROJECT_PATH_REQUIRED' ? LOCAL_PATH_REQUIRED : ERROR_CODE_MESSAGES[error.code] };
}
