// Errors thrown by the API client (src/api/api-client.js). Every one carries
// the effective request ID, so the error UI can show it for support.

/** Base class: any failed API request. `status` is null when there was no response. */
export class ApiClientError extends Error {
  constructor(message, { status = null, requestId = null, cause } = {}) {
    super(message, cause === undefined ? undefined : { cause });
    this.name = 'ApiClientError';
    this.status = status;
    this.requestId = requestId;
  }
}

/**
 * The API answered with the documented error envelope (contract §3, §10).
 * Branch on `code` (one of `ERROR_CODES`), never on `message`.
 */
export class ApiError extends ApiClientError {
  constructor({ status, code, message, details = [], requestId }) {
    super(message, { status, requestId });
    this.name = 'ApiError';
    this.code = code;
    this.details = details;
  }
}

/** The request did not get a response: the API is down, offline, or CORS blocked it. */
export class NetworkError extends ApiClientError {
  constructor({ requestId, cause }) {
    super('The API could not be reached.', { requestId, cause });
    this.name = 'NetworkError';
  }
}

/** The response does not match the contract: not JSON, wrong envelope or wrong data shape. */
export class InvalidResponseError extends ApiClientError {
  constructor(reason, { status, requestId, cause }) {
    super(`The API returned an unexpected response: ${reason}.`, { status, requestId, cause });
    this.name = 'InvalidResponseError';
  }
}

/** True when `error` is an `ApiError` and, if codes are given, has one of them. */
export function isApiError(error, ...codes) {
  return error instanceof ApiError && (codes.length === 0 || codes.includes(error.code));
}
