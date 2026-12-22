import { z } from 'zod';
import { describe, expect, it, vi } from 'vitest';

import { apiPath, buildQueryString, createApiClient } from '../../src/api/api-client.js';
import { ApiError, InvalidResponseError, isApiError, NetworkError } from '../../src/api/api-errors.js';

const BASE_URL = 'http://api.test/api/v1';

function jsonResponse(body, { status = 200, headers = {} } = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  });
}

function clientReturning(response) {
  const fetch = vi.fn(async () => (typeof response === 'function' ? response() : response));
  return { fetch, api: createApiClient({ baseUrl: `${BASE_URL}/`, fetch }) };
}

const itemSchema = z.strictObject({ id: z.string(), name: z.string() });
const meta = { page: 1, pageSize: 20, totalItems: 1, totalPages: 1 };

describe('request', () => {
  it('sends GET to the base URL with Accept, a request ID and the query string', async () => {
    const { fetch, api } = clientReturning(jsonResponse({ data: { id: 'p1', name: 'A' } }));
    await api.get('/projects', { query: { page: 2, q: 'a b', projectId: null, isEnabled: false, sortBy: undefined } });

    const [url, init] = fetch.mock.calls[0];
    expect(url).toBe(`${BASE_URL}/projects?page=2&q=a+b&projectId=null&isEnabled=false`);
    expect(init.method).toBe('GET');
    expect(init.headers.Accept).toBe('application/json');
    expect(init.headers['X-Request-Id']).toMatch(/^req_[0-9a-f-]{36}$/);
    expect(init.headers['Content-Type']).toBeUndefined();
    expect(init.body).toBeUndefined();
  });

  it('sends a JSON body with Content-Type, and the caller request ID when given', async () => {
    const { fetch, api } = clientReturning(jsonResponse({ data: { id: 'p1', name: 'A' } }, { status: 201 }));
    await api.post('/projects', { body: { name: 'A' }, requestId: 'req_given' });

    const [, init] = fetch.mock.calls[0];
    expect(init.method).toBe('POST');
    expect(init.headers['Content-Type']).toBe('application/json');
    expect(init.headers['X-Request-Id']).toBe('req_given');
    expect(JSON.parse(init.body)).toEqual({ name: 'A' });
  });

  it('passes the abort signal and rethrows AbortError unchanged', async () => {
    const controller = new AbortController();
    const abort = new DOMException('aborted', 'AbortError');
    const fetch = vi.fn(async () => {
      throw abort;
    });
    const api = createApiClient({ baseUrl: BASE_URL, fetch });

    await expect(api.get('/projects', { signal: controller.signal })).rejects.toBe(abort);
    expect(fetch.mock.calls[0][1].signal).toBe(controller.signal);
  });

  it('rejects paths without a leading slash or with a query', async () => {
    const { api } = clientReturning(jsonResponse({ data: null }));
    await expect(api.get('projects')).rejects.toThrow(TypeError);
    await expect(api.get('/projects?page=2')).rejects.toThrow(TypeError);
  });
});

describe('success envelopes', () => {
  it('get resolves to data checked against the schema', async () => {
    const { api } = clientReturning(jsonResponse({ data: { id: 'p1', name: 'A' } }));
    await expect(api.get('/projects/p1', { schema: itemSchema })).resolves.toEqual({ id: 'p1', name: 'A' });
  });

  it('list resolves to data and meta', async () => {
    const { api } = clientReturning(jsonResponse({ data: [{ id: 'p1', name: 'A' }], meta }));
    await expect(api.list('/projects', { itemSchema })).resolves.toEqual({ data: [{ id: 'p1', name: 'A' }], meta });
  });

  it('resolves to undefined on 204 No Content', async () => {
    const { api } = clientReturning(new Response(null, { status: 204 }));
    await expect(api.delete('/things/1')).resolves.toBeUndefined();
  });

  it.each([
    ['a bare body', { id: 'p1', name: 'A' }],
    ['extra top-level keys', { data: { id: 'p1', name: 'A' }, extra: true }],
    ['data of the wrong shape', { data: { id: 'p1' } }],
  ])('rejects %s with InvalidResponseError carrying the request ID', async (_label, body) => {
    const { api } = clientReturning(jsonResponse(body, { headers: { 'X-Request-Id': 'req_srv' } }));
    const error = await api.get('/projects/p1', { schema: itemSchema }).catch((caught) => caught);
    expect(error).toBeInstanceOf(InvalidResponseError);
    expect(error.status).toBe(200);
    expect(error.requestId).toBe('req_srv');
  });

  it('rejects a list without valid meta', async () => {
    const { api } = clientReturning(jsonResponse({ data: [], meta: { ...meta, totalItems: 0 } }));
    await expect(api.list('/projects', { itemSchema })).rejects.toBeInstanceOf(InvalidResponseError);
  });

  it('rejects a body that is not JSON', async () => {
    const { api } = clientReturning(new Response('<html>Bad gateway</html>', { status: 200 }));
    await expect(api.get('/projects')).rejects.toBeInstanceOf(InvalidResponseError);
  });
});

describe('error envelope', () => {
  const envelope = {
    error: {
      code: 'VALIDATION_ERROR',
      message: 'The request contains invalid fields.',
      details: [{ field: 'name', code: 'too_small', message: 'Name is required.' }],
      requestId: 'req_envelope',
    },
  };

  it('throws ApiError with status, code, details and the envelope request ID', async () => {
    const { api } = clientReturning(jsonResponse(envelope, { status: 400, headers: { 'X-Request-Id': 'req_header' } }));
    const error = await api.post('/projects', { body: {} }).catch((caught) => caught);

    expect(error).toBeInstanceOf(ApiError);
    expect(error.status).toBe(400);
    expect(error.code).toBe('VALIDATION_ERROR');
    expect(error.details).toEqual(envelope.error.details);
    expect(error.requestId).toBe('req_envelope');
    expect(isApiError(error, 'VALIDATION_ERROR')).toBe(true);
    expect(isApiError(error, 'CONFLICT')).toBe(false);
  });

  it('defaults details to an empty list', async () => {
    const body = { error: { code: 'RESOURCE_NOT_FOUND', message: 'Not found.', requestId: 'req_1' } };
    const { api } = clientReturning(jsonResponse(body, { status: 404 }));
    const error = await api.get('/projects/x').catch((caught) => caught);
    expect(error.code).toBe('RESOURCE_NOT_FOUND');
    expect(error.details).toEqual([]);
  });

  it.each([
    ['an unknown code', { error: { code: 'TEAPOT', message: 'No.', requestId: 'req_1' } }],
    ['no envelope', { message: 'Bad gateway' }],
  ])('treats a non-2xx response with %s as InvalidResponseError', async (_label, body) => {
    const { api } = clientReturning(jsonResponse(body, { status: 502, headers: { 'X-Request-Id': 'req_header' } }));
    const error = await api.get('/projects').catch((caught) => caught);
    expect(error).toBeInstanceOf(InvalidResponseError);
    expect(error.status).toBe(502);
    expect(error.requestId).toBe('req_header');
  });

  it('keeps the sent request ID when the response has none', async () => {
    const { api } = clientReturning(new Response('oops', { status: 500 }));
    const error = await api.get('/projects', { requestId: 'req_sent' }).catch((caught) => caught);
    expect(error.requestId).toBe('req_sent');
  });
});

describe('network failure', () => {
  it('throws NetworkError with the sent request ID and the cause', async () => {
    const cause = new TypeError('Failed to fetch');
    const fetch = vi.fn(async () => {
      throw cause;
    });
    const api = createApiClient({ baseUrl: BASE_URL, fetch });
    const error = await api.get('/projects', { requestId: 'req_sent' }).catch((caught) => caught);

    expect(error).toBeInstanceOf(NetworkError);
    expect(error.status).toBeNull();
    expect(error.requestId).toBe('req_sent');
    expect(error.cause).toBe(cause);
    expect(isApiError(error)).toBe(false);
  });
});

describe('apiPath', () => {
  it('encodes each value as one path segment', () => {
    expect(apiPath`/projects/${'a/b?c'}/archive`).toBe('/projects/a%2Fb%3Fc/archive');
  });

  it('rejects empty and non-string values', () => {
    expect(() => apiPath`/projects/${''}`).toThrow(TypeError);
    expect(() => apiPath(['/projects/', ''], undefined)).toThrow(TypeError);
  });
});

describe('buildQueryString', () => {
  it('returns an empty string when nothing is set', () => {
    expect(buildQueryString({ q: undefined })).toBe('');
    expect(buildQueryString()).toBe('');
  });

  it('rejects arrays and objects (no repeated parameters in v1)', () => {
    expect(() => buildQueryString({ status: ['todo', 'done'] })).toThrow(TypeError);
    expect(() => buildQueryString({ filter: {} })).toThrow(TypeError);
  });
});

describe('authentication (ADR-002)', () => {
  const unauthorized = () =>
    jsonResponse(
      { error: { code: 'UNAUTHORIZED', message: 'Authentication is required.', requestId: 'req_401' } },
      { status: 401 },
    );

  function authClient(response, { token = 'header.payload.signature', onUnauthorized = vi.fn() } = {}) {
    const fetch = vi.fn(async () => response());
    const getAccessToken = vi.fn(async () => token);
    const api = createApiClient({ baseUrl: BASE_URL, fetch, getAccessToken, onUnauthorized });
    return { fetch, getAccessToken, onUnauthorized, api };
  }

  it('sends the access token as a Bearer Authorization header on every request', async () => {
    const { fetch, getAccessToken, api } = authClient(() => jsonResponse({ data: { id: 'p1', name: 'A' } }));
    await api.get('/projects/p1');
    await api.post('/projects', { body: { name: 'A' } });
    expect(getAccessToken).toHaveBeenCalledTimes(2);
    for (const [, init] of fetch.mock.calls) {
      expect(init.headers.Authorization).toBe('Bearer header.payload.signature');
    }
  });

  it('sends no Authorization header without a token (sign-in off)', async () => {
    const { fetch, api } = authClient(() => jsonResponse({ data: {} }), { token: null });
    await api.get('/projects');
    expect(fetch.mock.calls[0][1].headers).not.toHaveProperty('Authorization');
  });

  it('reports a 401 to onUnauthorized and still rejects with the ApiError', async () => {
    const { api, onUnauthorized } = authClient(unauthorized);
    const error = await api.get('/projects').catch((caught) => caught);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 401, code: 'UNAUTHORIZED', requestId: 'req_401' });
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
  });

  it('keeps the 401 ApiError when onUnauthorized throws or rejects', async () => {
    for (const onUnauthorized of [
      () => {
        throw new Error('boom');
      },
      async () => {
        throw new Error('boom');
      },
    ]) {
      const { api } = authClient(unauthorized, { onUnauthorized });
      await expect(api.get('/projects')).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
    }
  });

  it('does not call onUnauthorized for other errors', async () => {
    const { api, onUnauthorized } = authClient(() =>
      jsonResponse(
        { error: { code: 'RESOURCE_NOT_FOUND', message: 'Missing.', requestId: 'req_404' } },
        { status: 404 },
      ),
    );
    await expect(api.get('/projects/x')).rejects.toBeInstanceOf(ApiError);
    expect(onUnauthorized).not.toHaveBeenCalled();
  });

  it('rejects with a NetworkError, without calling the API, when the token cannot be read', async () => {
    const fetch = vi.fn();
    const api = createApiClient({
      baseUrl: BASE_URL,
      fetch,
      getAccessToken: async () => {
        throw new Error('refresh failed');
      },
    });
    await expect(api.get('/projects')).rejects.toBeInstanceOf(NetworkError);
    expect(fetch).not.toHaveBeenCalled();
  });
});
