import { ERROR_CODES } from '@devpilot/contracts';

import { ApiError } from '../../common/errors/api-error.js';

/** Unknown, malformed or someone else's provider: the same 404 (contract §10, ADR-001). */
export const aiProviderNotFound = () =>
  new ApiError(ERROR_CODES.RESOURCE_NOT_FOUND, 'The requested resource does not exist.');
