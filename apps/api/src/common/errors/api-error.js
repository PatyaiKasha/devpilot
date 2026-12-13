import { ERROR_HTTP_STATUS } from '@devpilot/contracts';

/**
 * An expected API failure with a stable contract error code (contract §10).
 * The HTTP status comes from the contract, never from the caller.
 * `message` is shown to clients, so it must not contain internal details.
 */
export class ApiError extends Error {
  constructor(code, message, { details, cause } = {}) {
    if (!Object.hasOwn(ERROR_HTTP_STATUS, code)) {
      throw new TypeError(`Unknown API error code: ${code}`);
    }
    super(message, cause ? { cause } : undefined);
    this.name = 'ApiError';
    this.code = code;
    this.statusCode = ERROR_HTTP_STATUS[code];
    this.details = details;
  }
}
