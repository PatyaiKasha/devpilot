import { ERROR_CODES } from '@devpilot/contracts';

import { ApiError } from '../../common/errors/api-error.js';

/** Unknown, malformed or someone else's execution: the same 404 (contract §10, ADR-001). */
export const executionNotFound = () =>
  new ApiError(ERROR_CODES.RESOURCE_NOT_FOUND, 'The requested resource does not exist.');

/** The `projectId` filter is malformed, unknown or someone else's, as in the other lists. */
export const projectNotFound = () =>
  new ApiError(ERROR_CODES.PROJECT_NOT_FOUND, 'The referenced project does not exist.');

/**
 * References of a create payload that cannot be used (contract §8.10):
 * `details[]` names each one by its payload field. `code` is `not_found`
 * (malformed, unknown or someone else's), `archived` (a task), or
 * `other_project` (a task of a project other than the given one).
 *
 * @param {{ field: string, code: 'not_found' | 'archived' | 'other_project', message: string }[]} details
 */
export const invalidReference = (details) =>
  new ApiError(ERROR_CODES.INVALID_REFERENCE, 'The request references records that are not available.', {
    details,
  });

export const agentProfileDisabled = () =>
  new ApiError(ERROR_CODES.AGENT_PROFILE_DISABLED, 'The agent profile is not enabled.');

export const projectArchived = () =>
  new ApiError(ERROR_CODES.PROJECT_ARCHIVED, 'The referenced project is archived.');

export const projectPathRequired = () =>
  new ApiError(ERROR_CODES.PROJECT_PATH_REQUIRED, 'The referenced project has no local folder.');

/** Cancelling an execution whose status is final (contract §8.10). */
export const executionFinished = () =>
  new ApiError(ERROR_CODES.EXECUTION_FINISHED, 'The execution has already finished.');

/** Committing the changes of an execution whose status is not final yet (contract §8.10). */
export const executionNotFinished = () =>
  new ApiError(ERROR_CODES.EXECUTION_NOT_FINISHED, 'The execution has not finished yet.');

/** No changes, or changes that were not shown in full (contract §8.10). */
export const executionNotCommittable = () =>
  new ApiError(ERROR_CODES.EXECUTION_NOT_COMMITTABLE, 'The execution has no changes that DevPilot can commit.');

export const executionAlreadyCommitted = () =>
  new ApiError(ERROR_CODES.EXECUTION_ALREADY_COMMITTED, 'The commit was already made or requested.');
