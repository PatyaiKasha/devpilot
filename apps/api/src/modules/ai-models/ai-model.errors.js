import { ERROR_CODES } from '@devpilot/contracts';

import { ApiError } from '../../common/errors/api-error.js';

/** Unknown, malformed or someone else's model: the same 404 (contract §10, ADR-001). */
export const aiModelNotFound = () =>
  new ApiError(ERROR_CODES.RESOURCE_NOT_FOUND, 'The requested resource does not exist.');

/** `providerId` (body or query) that is malformed, unknown or someone else's (contract §8.5, ADR-001). */
export const providerNotFound = () =>
  new ApiError(ERROR_CODES.PROVIDER_NOT_FOUND, 'The referenced provider does not exist.');
