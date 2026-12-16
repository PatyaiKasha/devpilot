import { ERROR_CODES } from '@devpilot/contracts';

import { ApiError } from '../../common/errors/api-error.js';

/** Unknown, malformed or someone else's document: the same 404 (contract §10, ADR-001). */
export const documentNotFound = () =>
  new ApiError(ERROR_CODES.RESOURCE_NOT_FOUND, 'The requested resource does not exist.');

/** Archive or PATCH of an archived document (contract §12, G-07). */
export const documentAlreadyArchived = () =>
  new ApiError(ERROR_CODES.ALREADY_ARCHIVED, 'The knowledge document is archived.');

/** `projectId` (body or query) that is malformed, unknown or someone else's (contract §7.7, ADR-001). */
export const projectNotFound = () =>
  new ApiError(ERROR_CODES.PROJECT_NOT_FOUND, 'The referenced project does not exist.');

/** A document cannot be added to an archived project (contract §8.1, architecture §6.6). */
export const projectArchived = () =>
  new ApiError(ERROR_CODES.PROJECT_ARCHIVED, 'The referenced project is archived.');
