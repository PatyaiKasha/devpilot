import { ERROR_CODES } from '@devpilot/contracts';

import { ApiError } from '../../common/errors/api-error.js';

/** Unknown, malformed or someone else's profile: the same 404 (contract §10, ADR-001). */
export const agentProfileNotFound = () =>
  new ApiError(ERROR_CODES.RESOURCE_NOT_FOUND, 'The requested resource does not exist.');

/**
 * One or more references of a profile payload are invalid (contract §7.6,
 * G-08): `details[]` names each one, `field` being the payload path
 * (`preferredToolId`, `projectIds.2`, …) and `code` either `not_found`
 * (malformed, unknown or someone else's) or `archived` (an archived project or
 * document being added).
 *
 * @param {{ field: string, code: 'not_found' | 'archived', message: string }[]} details
 */
export const invalidReference = (details) =>
  new ApiError(ERROR_CODES.INVALID_REFERENCE, 'The request references records that are not available.', {
    details,
  });
