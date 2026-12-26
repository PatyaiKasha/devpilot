import { ERROR_CODES } from '@devpilot/contracts';

import { ApiError } from '../../common/errors/api-error.js';

/** Unknown, malformed or someone else's task: the same 404 (contract §10, ADR-001). */
export const taskNotFound = () =>
  new ApiError(ERROR_CODES.RESOURCE_NOT_FOUND, 'The requested resource does not exist.');

/** Archive, PATCH or status change of an archived task (contract §12, G-07). */
export const taskAlreadyArchived = () =>
  new ApiError(ERROR_CODES.ALREADY_ARCHIVED, 'The task is archived.');

/** Deleting a task while one of its executions is queued or being run (contract §8.2, D-025). */
export const taskInUse = () =>
  new ApiError(ERROR_CODES.TASK_IN_USE, 'An execution of the task has not finished yet.');

/** `projectId` (body or query) that is malformed, unknown or someone else's (contract §7.2, ADR-001). */
export const projectNotFound = () =>
  new ApiError(ERROR_CODES.PROJECT_NOT_FOUND, 'The referenced project does not exist.');

/** A task cannot be added to an archived project (contract §8.1, architecture §6.2). */
export const projectArchived = () =>
  new ApiError(ERROR_CODES.PROJECT_ARCHIVED, 'The referenced project is archived.');
