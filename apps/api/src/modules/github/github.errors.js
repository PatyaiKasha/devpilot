import { ERROR_CODES } from '@devpilot/contracts';

import { ApiError } from '../../common/errors/api-error.js';

export const gitHubRepositoryRequired = () =>
  new ApiError(ERROR_CODES.GITHUB_REPOSITORY_REQUIRED, 'The project has no address of a repository on github.com.');

/** GitHub answers the same for a missing repository and for one the token cannot see. */
export const gitHubRepositoryNotFound = () =>
  new ApiError(ERROR_CODES.GITHUB_REPOSITORY_NOT_FOUND, 'GitHub has no such repository, or it is private and not open to DevPilot.');

export const gitHubAccessRefused = () =>
  new ApiError(ERROR_CODES.GITHUB_ACCESS_REFUSED, 'GitHub refused the access.');

export const gitHubRateLimited = () =>
  new ApiError(ERROR_CODES.GITHUB_RATE_LIMITED, 'The request limit of GitHub is reached.');

export const gitHubUnavailable = (cause) =>
  new ApiError(ERROR_CODES.GITHUB_UNAVAILABLE, 'GitHub did not answer as expected.', { cause });
