import { ERROR_CODES } from '@devpilot/contracts';

import { ApiError } from '../../common/errors/api-error.js';

/** Unknown, malformed or someone else's project: the same 404 (contract §10, ADR-001). */
export const projectNotFound = () =>
  new ApiError(ERROR_CODES.RESOURCE_NOT_FOUND, 'The requested resource does not exist.');

/** Archive of an archived project, or PATCH of one (contract §12, G-07). */
export const projectAlreadyArchived = () =>
  new ApiError(ERROR_CODES.ALREADY_ARCHIVED, 'The project is archived.');

/** Restore of an active project (contract §12). */
export const projectNotArchived = () =>
  new ApiError(ERROR_CODES.NOT_ARCHIVED, 'The project is not archived.');
