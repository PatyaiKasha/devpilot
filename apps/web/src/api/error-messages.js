// User-facing text for API failures. Chosen by `error.code` (contract §10),
// never by the server's message text. Every code in ERROR_CODES has an entry;
// test/api/error-messages.test.js fails when a code is added without one.
import { ERROR_CODES } from '@devpilot/contracts';

import { ApiError, InvalidResponseError, NetworkError } from './api-errors.js';

export const ERROR_CODE_MESSAGES = Object.freeze({
  [ERROR_CODES.VALIDATION_ERROR]: 'Some values are not valid. Check them and try again.',
  [ERROR_CODES.UNAUTHORIZED]: 'You are not signed in, or your session has ended.',
  [ERROR_CODES.FORBIDDEN]: 'You are not allowed to do this.',
  [ERROR_CODES.RESOURCE_NOT_FOUND]: 'This item does not exist or is no longer available.',
  [ERROR_CODES.PROJECT_NOT_FOUND]: 'The project does not exist or is no longer available.',
  [ERROR_CODES.PROVIDER_NOT_FOUND]: 'The provider does not exist or is no longer available.',
  [ERROR_CODES.ALREADY_ARCHIVED]: 'This item is already archived.',
  [ERROR_CODES.NOT_ARCHIVED]: 'This item is not archived.',
  [ERROR_CODES.CONFLICT]: 'This change conflicts with the current data. Reload and try again.',
  [ERROR_CODES.PROJECT_NAME_CONFLICT]: 'A project with this name already exists.',
  [ERROR_CODES.EXECUTION_FINISHED]: 'This run has already finished.',
  [ERROR_CODES.EXECUTION_NOT_FINISHED]: 'This run has not finished yet.',
  [ERROR_CODES.EXECUTION_NOT_COMMITTABLE]: 'This run has no changes that DevPilot can commit.',
  [ERROR_CODES.EXECUTION_ALREADY_COMMITTED]: 'The commit of this run was already made or requested.',
  [ERROR_CODES.TASK_IN_USE]: 'A run of this task has not finished yet. Cancel the run or wait until it ends.',
  [ERROR_CODES.INVALID_REFERENCE]: 'A linked item is not valid or has been archived.',
  [ERROR_CODES.PROJECT_ARCHIVED]: 'The project is archived. Restore it first.',
  [ERROR_CODES.INVALID_STATUS_TRANSITION]: 'This status change is not allowed.',
  [ERROR_CODES.INVALID_MODEL_METADATA]: 'The model details are not consistent. Check them and try again.',
  [ERROR_CODES.INVALID_PROJECT_PATH]: 'This folder cannot be used. Choose a Git project inside an allowed folder.',
  [ERROR_CODES.PROJECT_PATH_REQUIRED]: 'The project has no local folder. Add one first.',
  [ERROR_CODES.AGENT_PROFILE_DISABLED]: 'The agent profile is disabled. Enable it first.',
  [ERROR_CODES.GITHUB_REPOSITORY_REQUIRED]: 'The project has no address of a GitHub repository. Add one first.',
  [ERROR_CODES.GITHUB_REPOSITORY_NOT_FOUND]:
    'GitHub has no such repository, or it is private. A private repository needs a GitHub token that can read it.',
  [ERROR_CODES.GITHUB_ACCESS_REFUSED]: 'GitHub refused the access. Check the GitHub token in the settings of the API: it may have expired.',
  [ERROR_CODES.GITHUB_UNAVAILABLE]: 'GitHub could not be reached or gave an unexpected answer. Try again later.',
  [ERROR_CODES.GITHUB_RATE_LIMITED]: 'The request limit of GitHub is reached. Try again later, or add a GitHub token for a higher limit.',
  [ERROR_CODES.JIRA_NOT_CONFIGURED]: 'The import from Jira needs settings that are missing. Add them to the settings of the API and restart DevPilot.',
  [ERROR_CODES.INVALID_JIRA_ISSUE]: 'Enter an issue key such as ABC-123, or a link to an issue of your Jira site.',
  [ERROR_CODES.JIRA_ISSUE_NOT_FOUND]: 'Jira has no such issue, or the account of the Jira token cannot see it.',
  [ERROR_CODES.JIRA_ACCESS_REFUSED]:
    'Jira refused the access. Check the Jira email and token in the settings of the API: the token may have expired, or it lacks the scope read:jira-work.',
  [ERROR_CODES.JIRA_UNAVAILABLE]: 'Jira could not be reached or gave an unexpected answer. Check the cloud ID in the settings of the API, or try again later.',
  [ERROR_CODES.JIRA_RATE_LIMITED]: 'The request limit of Jira is reached. Try again later.',
  [ERROR_CODES.RATE_LIMITED]: 'Too many requests. Wait a moment and try again.',
  [ERROR_CODES.INTERNAL_ERROR]: 'The server could not complete the request. Try again later.',
});

const NETWORK_MESSAGE = 'The DevPilot API could not be reached. Check your connection and try again.';
const INVALID_RESPONSE_MESSAGE = 'The DevPilot API returned an unexpected response. Try again later.';
const UNKNOWN_MESSAGE = 'Something went wrong. Try again.';

/**
 * What the error UI shows for a failed request: a message chosen by error
 * code or error kind, and the request ID (null when there is none).
 */
export function describeError(error) {
  let message = UNKNOWN_MESSAGE;
  if (error instanceof ApiError) message = ERROR_CODE_MESSAGES[error.code] ?? UNKNOWN_MESSAGE;
  else if (error instanceof NetworkError) message = NETWORK_MESSAGE;
  else if (error instanceof InvalidResponseError) message = INVALID_RESPONSE_MESSAGE;

  return { message, requestId: error?.requestId ?? null };
}
