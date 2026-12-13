import { ERROR_CODES } from '@devpilot/contracts';

import { ApiError } from './errors/api-error.js';

/**
 * The UUID text form PostgreSQL stores (ADR-001): 8-4-4-4-12 hex digits, any
 * version, any case. The contract keeps IDs opaque; only the backend checks
 * this, so a malformed ID never reaches a `UUID` column as a cast error.
 */
export const UUID_PATTERN = /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i;

export function isUuid(value) {
  return typeof value === 'string' && UUID_PATTERN.test(value);
}

const NOT_FOUND_MESSAGE = 'The requested resource does not exist.';

/**
 * Guard for a path parameter (`/projects/:projectId`). A malformed ID gets
 * exactly the error an unknown one gets: `404 RESOURCE_NOT_FOUND`, never 400.
 *
 * @returns {string} the ID, unchanged
 */
export function requireResourceId(value) {
  if (!isUuid(value)) throw new ApiError(ERROR_CODES.RESOURCE_NOT_FOUND, NOT_FOUND_MESSAGE);
  return value;
}

/**
 * Guard for a body or query reference (`projectId`, `providerId`, …).
 * `notFound` builds the error the contract specifies for an unknown value of
 * that field (`PROJECT_NOT_FOUND`, `INVALID_REFERENCE`, …); the same factory
 * must be used when the lookup finds nothing, so both cases match.
 *
 * @param {unknown} value
 * @param {() => ApiError} notFound
 * @returns {string} the ID, unchanged
 */
export function requireReferenceId(value, notFound) {
  if (!isUuid(value)) throw notFound();
  return value;
}
