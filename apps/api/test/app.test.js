import { Writable } from 'node:stream';

import { errorResponseSchema } from '@devpilot/contracts';
import { afterEach, describe, expect, it } from 'vitest';
import { z } from 'zod';

import { buildApp, loggerOptions } from '../src/app.js';
import { ApiError } from '../src/common/errors/api-error.js';
import { createTestApp, testConfig } from './helpers.js';

let app;
afterEach(async () => {
  await app?.close();
  app = undefined;
});

/** Asserts a contract error envelope and returns its `error` object. */
function expectErrorEnvelope(response, statusCode, code) {
  expect(response.statusCode).toBe(statusCode);
  expect(response.headers['content-type']).toMatch(/^application\/json/);
  const body = response.json();
  expect(errorResponseSchema.safeParse(body).success).toBe(true);
  expect(body.error.code).toBe(code);
  expect(body.error.requestId).toBe(response.headers['x-request-id']);
  return body.error;
}

/** Test-only routes that throw each kind of error. */
function failingRoutes(instance, _options, done) {
  instance.get('/api/v1/test/zod', () => {
    z.strictObject({ name: z.string().min(1), tags: z.array(z.string()) }).parse({
      name: '',
      tags: [1],
    });
  });
  instance.get('/api/v1/test/api-error', () => {
    throw new ApiError('ALREADY_ARCHIVED', 'Project is already archived.');
  });
  instance.get('/api/v1/test/crash', () => {
    throw new Error('connect ECONNREFUSED 10.0.0.5:5432 password=hunter2');
  });
  instance.post(
    '/api/v1/test/json-schema',
    {
      schema: {
        body: {
          type: 'object',
          required: ['name'],
          properties: { name: { type: 'string', minLength: 1 } },
        },
      },
    },
    () => ({ data: {} }),
  );
  instance.post('/api/v1/test/echo', (request) => ({ data: request.body }));
  done();
}

describe('request ID', () => {
  it('generates an ID and returns it in X-Request-Id', async () => {
    app = await createTestApp();
    const response = await app.inject({ method: 'GET', url: '/health/live' });
    expect(response.headers['x-request-id']).toMatch(/^req_[\da-f-]{36}$/);
  });

  it('reuses a well-formed caller X-Request-Id', async () => {
    app = await createTestApp();
    const response = await app.inject({
      method: 'GET',
      url: '/nope',
      headers: { 'x-request-id': 'trace-abc_123.4:5' },
    });
    expect(expectErrorEnvelope(response, 404, 'RESOURCE_NOT_FOUND').requestId).toBe(
      'trace-abc_123.4:5',
    );
  });

  it.each(['has space', '<script>', 'x'.repeat(129), ''])(
    'replaces a malformed caller ID (%s)',
    async (value) => {
      app = await createTestApp();
      const response = await app.inject({
        method: 'GET',
        url: '/health/live',
        headers: { 'x-request-id': value },
      });
      expect(response.headers['x-request-id']).toMatch(/^req_/);
    },
  );
});

describe('error envelope', () => {
  it('returns 404 RESOURCE_NOT_FOUND for unknown routes, inside and outside /api/v1', async () => {
    app = await createTestApp();
    for (const url of ['/api/v1/does-not-exist', '/unknown', '/api/v2/projects']) {
      const response = await app.inject({ method: 'GET', url });
      expectErrorEnvelope(response, 404, 'RESOURCE_NOT_FOUND');
    }
  });

  it('maps a ZodError to 400 VALIDATION_ERROR with field details', async () => {
    app = await createTestApp({ extend: failingRoutes });
    const response = await app.inject({ method: 'GET', url: '/api/v1/test/zod' });
    const error = expectErrorEnvelope(response, 400, 'VALIDATION_ERROR');
    expect(error.details.map((detail) => detail.field)).toEqual(['name', 'tags.0']);
    expect(error.details[0].code).toBe('too_small');
    expect(error.details[1].code).toBe('invalid_type');
  });

  it('maps Fastify schema validation to 400 VALIDATION_ERROR with details', async () => {
    app = await createTestApp({ extend: failingRoutes });
    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/test/json-schema',
      payload: { name: '' },
    });
    const error = expectErrorEnvelope(response, 400, 'VALIDATION_ERROR');
    expect(error.details).toEqual([
      expect.objectContaining({ field: 'name', code: 'minLength' }),
    ]);
  });

  it('maps malformed JSON to 400 VALIDATION_ERROR without echoing the input', async () => {
    app = await createTestApp({ extend: failingRoutes });
    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/test/echo',
      headers: { 'content-type': 'application/json' },
      payload: '{"name": secret-token',
    });
    const error = expectErrorEnvelope(response, 400, 'VALIDATION_ERROR');
    expect(response.body).not.toContain('secret-token');
    expect(error.message).toBe('The request is malformed.');
  });

  it('maps an unsupported content type to 400 VALIDATION_ERROR', async () => {
    app = await createTestApp({ extend: failingRoutes });
    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/test/echo',
      headers: { 'content-type': 'application/xml' },
      payload: '<a/>',
    });
    expectErrorEnvelope(response, 400, 'VALIDATION_ERROR');
  });

  it('uses the contract status and message of an ApiError', async () => {
    app = await createTestApp({ extend: failingRoutes });
    const response = await app.inject({ method: 'GET', url: '/api/v1/test/api-error' });
    const error = expectErrorEnvelope(response, 409, 'ALREADY_ARCHIVED');
    expect(error.message).toBe('Project is already archived.');
    expect(error.details).toBeUndefined();
  });

  it('maps unknown errors to 500 INTERNAL_ERROR without internal details', async () => {
    app = await createTestApp({ extend: failingRoutes });
    const response = await app.inject({ method: 'GET', url: '/api/v1/test/crash' });
    const error = expectErrorEnvelope(response, 500, 'INTERNAL_ERROR');
    expect(error.message).toBe('An unexpected error occurred.');
    for (const leak of ['ECONNREFUSED', 'hunter2', '10.0.0.5', 'stack', 'at ']) {
      expect(response.body).not.toContain(leak);
    }
  });

  it('rejects ApiError codes outside the contract', () => {
    expect(() => new ApiError('TEAPOT', 'no')).toThrow(TypeError);
  });
});

describe('health', () => {
  it('serves liveness and readiness outside /api/v1', async () => {
    app = await createTestApp();
    for (const url of ['/health/live', '/health/ready']) {
      const response = await app.inject({ method: 'GET', url });
      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual({ status: 'ok' });
    }
    const versioned = await app.inject({ method: 'GET', url: '/api/v1/health/live' });
    expect(versioned.statusCode).toBe(404);
  });

  it('answers 503 without diagnostics when a readiness check fails', async () => {
    app = await createTestApp({
      readinessChecks: [
        async () => true,
        async () => {
          throw new Error('db host 10.0.0.5 unreachable');
        },
      ],
    });
    const response = await app.inject({ method: 'GET', url: '/health/ready' });
    expect(response.statusCode).toBe(503);
    expect(response.json()).toEqual({ status: 'unavailable' });

    const live = await app.inject({ method: 'GET', url: '/health/live' });
    expect(live.statusCode).toBe(200);
  });

  it('treats a check that returns false as not ready', async () => {
    app = await createTestApp({ readinessChecks: [async () => false] });
    const response = await app.inject({ method: 'GET', url: '/health/ready' });
    expect(response.statusCode).toBe(503);
  });
});

describe('CORS', () => {
  const env = { WEB_ORIGIN: 'http://localhost:3000' };

  it('allows an origin on the allowlist and exposes X-Request-Id', async () => {
    app = await createTestApp({ env });
    const response = await app.inject({
      method: 'GET',
      url: '/health/live',
      headers: { origin: 'http://localhost:3000' },
    });
    expect(response.headers['access-control-allow-origin']).toBe('http://localhost:3000');
    expect(response.headers['access-control-expose-headers']).toMatch(/x-request-id/i);
  });

  it('answers a preflight from an allowed origin', async () => {
    app = await createTestApp({ env });
    const response = await app.inject({
      method: 'OPTIONS',
      url: '/api/v1/projects',
      headers: {
        origin: 'http://localhost:3000',
        'access-control-request-method': 'PATCH',
        'access-control-request-headers': 'content-type,x-request-id',
      },
    });
    expect(response.statusCode).toBe(204);
    expect(response.headers['access-control-allow-origin']).toBe('http://localhost:3000');
    expect(response.headers['access-control-allow-methods']).toContain('PATCH');
  });

  it('sends no CORS headers to an origin outside the allowlist', async () => {
    app = await createTestApp({ env });
    const response = await app.inject({
      method: 'GET',
      url: '/health/live',
      headers: { origin: 'https://evil.example.com' },
    });
    expect(response.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('allows no cross-origin access when the allowlist is empty', async () => {
    app = await createTestApp();
    const response = await app.inject({
      method: 'GET',
      url: '/health/live',
      headers: { origin: 'http://localhost:3000' },
    });
    expect(response.headers['access-control-allow-origin']).toBeUndefined();
  });
});

describe('structured logging', () => {
  it('logs JSON with service and request ID, and redacts credentials', async () => {
    const lines = [];
    const stream = new Writable({
      write(chunk, _encoding, callback) {
        lines.push(...chunk.toString().trim().split('\n'));
        callback();
      },
    });
    const config = testConfig({ LOG_LEVEL: 'info' });
    app = await buildApp({ config, logger: { ...loggerOptions(config), stream } });
    await app.register(failingRoutes);
    // A careless log of the raw headers must still be redacted.
    app.addHook('onRequest', (request, _reply, next) => {
      request.log.info({ headers: request.headers }, 'headers');
      next();
    });
    await app.ready();

    await app.inject({
      method: 'GET',
      url: '/api/v1/test/crash',
      headers: {
        authorization: 'Bearer top-secret-token',
        cookie: 'session=top-secret-cookie',
        'x-request-id': 'log-test-1',
      },
    });

    const entries = lines.map((line) => JSON.parse(line));
    const failure = entries.find((entry) => entry.msg === 'request failed');
    expect(failure).toMatchObject({
      service: 'devpilot-api',
      requestId: 'log-test-1',
      errorCode: 'INTERNAL_ERROR',
      level: 50,
    });
    expect(lines.join('\n')).not.toContain('top-secret');
  });
});
