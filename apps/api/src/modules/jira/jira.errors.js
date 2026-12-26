import { ERROR_CODES } from '@devpilot/contracts';

import { ApiError } from '../../common/errors/api-error.js';

/** `missing`: the names of the settings, never a value. */
export const jiraNotConfigured = (missing) =>
  new ApiError(ERROR_CODES.JIRA_NOT_CONFIGURED, 'The import from Jira is not configured.', {
    details: missing.map((name) => ({ field: name, code: 'missing', message: `${name} is not set.` })),
  });

export const invalidJiraIssue = () =>
  new ApiError(ERROR_CODES.INVALID_JIRA_ISSUE, 'This is neither an issue key nor a link to an issue of the configured Jira site.');

/** Jira answers the same for a missing issue and for one the account cannot see. */
export const jiraIssueNotFound = () =>
  new ApiError(ERROR_CODES.JIRA_ISSUE_NOT_FOUND, 'Jira has no such issue, or the account of the token cannot see it.');

export const jiraAccessRefused = () => new ApiError(ERROR_CODES.JIRA_ACCESS_REFUSED, 'Jira refused the access.');

export const jiraRateLimited = () => new ApiError(ERROR_CODES.JIRA_RATE_LIMITED, 'The request limit of Jira is reached.');

export const jiraUnavailable = (cause) =>
  new ApiError(ERROR_CODES.JIRA_UNAVAILABLE, 'Jira did not answer as expected.', { cause });
