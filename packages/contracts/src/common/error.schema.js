import { z } from 'zod';

/**
 * Stable error codes and their HTTP status (contract §10). Clients branch on
 * `error.code`, never on the message text. Adding a code is a contract change.
 */
export const ERROR_HTTP_STATUS = Object.freeze({
  VALIDATION_ERROR: 400,
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  RESOURCE_NOT_FOUND: 404,
  PROJECT_NOT_FOUND: 404,
  PROVIDER_NOT_FOUND: 404,
  GITHUB_REPOSITORY_NOT_FOUND: 404,
  JIRA_ISSUE_NOT_FOUND: 404,
  ALREADY_ARCHIVED: 409,
  NOT_ARCHIVED: 409,
  CONFLICT: 409,
  PROJECT_NAME_CONFLICT: 409,
  EXECUTION_FINISHED: 409,
  EXECUTION_NOT_FINISHED: 409,
  EXECUTION_NOT_COMMITTABLE: 409,
  EXECUTION_ALREADY_COMMITTED: 409,
  TASK_IN_USE: 409,
  INVALID_REFERENCE: 422,
  PROJECT_ARCHIVED: 422,
  INVALID_STATUS_TRANSITION: 422,
  INVALID_MODEL_METADATA: 422,
  INVALID_PROJECT_PATH: 422,
  PROJECT_PATH_REQUIRED: 422,
  AGENT_PROFILE_DISABLED: 422,
  GITHUB_REPOSITORY_REQUIRED: 422,
  JIRA_NOT_CONFIGURED: 422,
  INVALID_JIRA_ISSUE: 422,
  RATE_LIMITED: 429,
  INTERNAL_ERROR: 500,
  GITHUB_ACCESS_REFUSED: 502,
  GITHUB_UNAVAILABLE: 502,
  JIRA_ACCESS_REFUSED: 502,
  JIRA_UNAVAILABLE: 502,
  GITHUB_RATE_LIMITED: 503,
  JIRA_RATE_LIMITED: 503,
});

/** `ERROR_CODES.VALIDATION_ERROR === 'VALIDATION_ERROR'`, etc. */
export const ERROR_CODES = Object.freeze(
  Object.fromEntries(Object.keys(ERROR_HTTP_STATUS).map((code) => [code, code])),
);

export const errorCodeSchema = z.enum(Object.keys(ERROR_HTTP_STATUS));

/** One entry of `error.details[]`: optional `field`, required `code` and `message`. */
export const errorDetailSchema = z.strictObject({
  field: z.string().min(1).optional(),
  code: z.string().min(1),
  message: z.string().min(1),
});

/** Every non-2xx response body (contract §3). `details` is optional. */
export const errorResponseSchema = z.strictObject({
  error: z.strictObject({
    code: errorCodeSchema,
    message: z.string().min(1),
    details: z.array(errorDetailSchema).optional(),
    requestId: z.string().min(1),
  }),
});
