import { ERROR_CODES } from '@devpilot/contracts';

import { ApiError } from '../../common/errors/api-error.js';

/** Unknown, malformed or someone else's project: the same 404 (contract §10, ADR-001). */
export const projectNotFound = () =>
  new ApiError(ERROR_CODES.RESOURCE_NOT_FOUND, 'The requested resource does not exist.');

/** Archive of an archived project, or PATCH of one (contract §12, G-07). */
export const projectAlreadyArchived = () =>
  new ApiError(ERROR_CODES.ALREADY_ARCHIVED, 'The project is archived.');

/**
 * `localPath` is not a Git working tree in an allowed folder (contract §7.1).
 * One message for every reason: it must not tell what exists on the disk.
 */
export const invalidProjectPath = () =>
  new ApiError(
    ERROR_CODES.INVALID_PROJECT_PATH,
    'The folder must be the top folder of a Git working tree inside a folder that the server allows.',
  );

/** The folder cannot be listed (contract §7.9). One message for every reason, as above. */
export const invalidProjectFolder = () =>
  new ApiError(ERROR_CODES.INVALID_PROJECT_PATH, 'The folder must be a readable folder inside a folder that the server allows.');

/** Restore of an active project (contract §12). */
export const projectNotArchived = () =>
  new ApiError(ERROR_CODES.NOT_ARCHIVED, 'The project is not archived.');
