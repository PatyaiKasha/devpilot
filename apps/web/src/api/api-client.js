// Fetch wrapper for the DevPilot API (`/api/v1`, contract §3). It sends the
// documented headers, parses the success, list and error envelopes with the
// shared schemas from @devpilot/contracts, and turns every failure into an
// error from ./api-errors.js that carries the request ID.
import { errorResponseSchema, listResponseSchema, successResponseSchema } from '@devpilot/contracts';
import { z } from 'zod';

import { endSession, getAccessToken } from '../auth/auth-client.js';
import { getApiBaseUrl } from '../config/api-config.js';

import { ApiError, InvalidResponseError, NetworkError } from './api-errors.js';

export const REQUEST_ID_HEADER = 'X-Request-Id';

const anyData = z.unknown();

/**
 * Builds an API path, encoding every interpolated value as one path segment:
 * apiPath`/projects/${projectId}/archive`.
 */
export function apiPath(strings, ...values) {
  return strings.reduce((path, part, index) => {
    if (index === 0) return part;
    const value = values[index - 1];
    if (typeof value !== 'string' || value === '') {
      throw new TypeError('apiPath values must be non-empty strings');
    }
    return `${path}${encodeURIComponent(value)}${part}`;
  }, '');
}

/**
 * Serializes query parameters (contract §4). `undefined` values are left out;
 * `null` becomes the literal `null` (G-09); numbers and booleans become strings.
 * Arrays and objects are rejected: v1 has no repeated parameters.
 */
export function buildQueryString(query = {}) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined) continue;
    if (value === null) {
      params.append(key, 'null');
    } else if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
      params.append(key, String(value));
    } else {
      throw new TypeError(`Query parameter "${key}" must be a string, number, boolean or null`);
    }
  }
  const text = params.toString();
  return text === '' ? '' : `?${text}`;
}

/** A caller correlation ID in the shape the API reuses (`req_<uuid>`), or null without crypto.randomUUID. */
function newRequestId() {
  const randomUUID = globalThis.crypto?.randomUUID;
  return typeof randomUUID === 'function' ? `req_${randomUUID.call(globalThis.crypto)}` : null;
}

function issuesOf(zodError) {
  return zodError.issues.map((issue) => `${issue.path.join('.') || '(root)'}: ${issue.message}`).join('; ');
}

/**
 * Creates an API client.
 *
 * Every method resolves to the parsed payload and rejects with an
 * `ApiClientError` subclass. An aborted request rejects with the fetch
 * `AbortError` unchanged, so callers can ignore it.
 *
 * - `get`, `post`, `patch`, `delete(path, { schema, ... })` resolve to `data`
 *   of `{ data }`, checked against `schema` (any value when omitted), or to
 *   `undefined` on `204 No Content`.
 * - `list(path, { itemSchema, ... })` resolves to `{ data, meta }`.
 *
 * Options: `query` (see buildQueryString), `body` (sent as JSON), `signal`,
 * `requestId` (default: a new `req_<uuid>`).
 *
 * Authentication (ADR-002): `getAccessToken()` is awaited before every
 * request; a token is sent as `Authorization: Bearer <token>`, and none is
 * sent when it resolves to null. `onUnauthorized()` runs, without being
 * awaited, when the API answers `401`, before the `ApiError` is thrown.
 *
 * @param {{
 *   baseUrl: string,
 *   fetch?: typeof globalThis.fetch,
 *   getAccessToken?: () => Promise<string | null>,
 *   onUnauthorized?: () => unknown,
 * }} options
 */
export function createApiClient({
  baseUrl,
  fetch: fetchImpl = (...args) => globalThis.fetch(...args),
  getAccessToken: accessToken = async () => null,
  onUnauthorized = () => {},
}) {
  const root = baseUrl.replace(/\/+$/, '');

  async function request(method, path, { query, body, signal, requestId = newRequestId(), responseSchema }) {
    if (typeof path !== 'string' || !path.startsWith('/') || /[?#]/.test(path)) {
      throw new TypeError('API path must start with "/" and must not contain a query or fragment; use `query`');
    }

    const headers = { Accept: 'application/json' };
    if (requestId) headers[REQUEST_ID_HEADER] = requestId;
    const init = { method, headers, signal };

    let token;
    try {
      token = await accessToken();
    } catch (error) {
      throw new NetworkError({ requestId, cause: error });
    }
    if (token) headers.Authorization = `Bearer ${token}`;
    if (body !== undefined) {
      headers['Content-Type'] = 'application/json';
      init.body = JSON.stringify(body);
    }

    let response;
    try {
      response = await fetchImpl(`${root}${path}${buildQueryString(query)}`, init);
    } catch (error) {
      if (error?.name === 'AbortError') throw error;
      throw new NetworkError({ requestId, cause: error });
    }

    const { status } = response;
    let effectiveRequestId = response.headers.get(REQUEST_ID_HEADER) || requestId;

    if (status === 204) return undefined;

    let payload;
    try {
      const text = await response.text();
      payload = JSON.parse(text);
    } catch (error) {
      if (error?.name === 'AbortError') throw error;
      throw new InvalidResponseError('the body is not JSON', { status, requestId: effectiveRequestId, cause: error });
    }

    if (!response.ok) {
      const parsed = errorResponseSchema.safeParse(payload);
      if (!parsed.success) {
        throw new InvalidResponseError(`HTTP ${status} without the error envelope`, {
          status,
          requestId: effectiveRequestId,
          cause: parsed.error,
        });
      }
      const { code, message, details, requestId: envelopeRequestId } = parsed.data.error;
      effectiveRequestId = envelopeRequestId;
      if (status === 401) notifyUnauthorized();
      throw new ApiError({ status, code, message, details, requestId: effectiveRequestId });
    }

    const parsed = responseSchema.safeParse(payload);
    if (!parsed.success) {
      throw new InvalidResponseError(issuesOf(parsed.error), {
        status,
        requestId: effectiveRequestId,
        cause: parsed.error,
      });
    }
    return parsed.data;
  }

  function notifyUnauthorized() {
    try {
      Promise.resolve(onUnauthorized()).catch(() => {});
    } catch {
      // A failing handler must not hide the 401 from the caller.
    }
  }

  async function single(method, path, { schema = anyData, ...options } = {}) {
    const envelope = await request(method, path, { ...options, responseSchema: successResponseSchema(schema) });
    return envelope === undefined ? undefined : envelope.data;
  }

  return Object.freeze({
    get: (path, options) => single('GET', path, options),
    post: (path, options) => single('POST', path, options),
    patch: (path, options) => single('PATCH', path, options),
    delete: (path, options) => single('DELETE', path, options),
    list: (path, { itemSchema = anyData, ...options } = {}) =>
      request('GET', path, { ...options, responseSchema: listResponseSchema(itemSchema) }),
  });
}

let defaultClient;

/**
 * The client for the configured API (NEXT_PUBLIC_API_BASE_URL), created on
 * first use. It signs requests with the Supabase session, when sign-in is on,
 * and ends the session when the API answers 401.
 */
export function getApiClient() {
  defaultClient ??= createApiClient({
    baseUrl: getApiBaseUrl(),
    getAccessToken: () => getAccessToken(),
    onUnauthorized: () => endSession(),
  });
  return defaultClient;
}
