// Supabase auth adapter (ADR-002, D-012) and owner scoping by token subject
// (D-013): token checks, adapter selection, the remote JWKS, and a cross-owner
// journey through the real app with two signed-in subjects.
import { createServer } from 'node:http';

import { errorResponseSchema } from '@devpilot/contracts';
import { createDbClient } from '@devpilot/database';
import { createLocalJWKSet, errors, exportJWK, generateKeyPair, SignJWT, UnsecuredJWT } from 'jose';
import { z } from 'zod';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createAuthAdapter } from '../src/auth/auth-adapter.js';
import {
  bearerToken,
  createSupabaseAuthAdapter,
  JWKS_TIMEOUT_MS,
  jwksUrlFor,
} from '../src/auth/supabase-auth-adapter.js';
import { buildApp } from '../src/app.js';
import { ConfigError } from '../src/config/env.js';
import { getActor } from '../src/plugins/auth-plugin.js';

import { bearer, createTestIssuer, TEST_AUDIENCE, TEST_ISSUER } from './auth-tokens.js';
import { createTestApp, TEST_DATABASE_URL, testConfig } from './helpers.js';

// This file's own subjects: no other test file sees their rows.
const SUBJECT = '5b1e0000-0000-4000-8000-000000000001';
const OTHER_SUBJECT = '5b1e0000-0000-4000-8000-000000000002';

const whoamiResponse = z.strictObject({ data: z.strictObject({ actorId: z.string() }) });

const SUPABASE_ENV = {
  AUTH_ADAPTER: 'supabase',
  AUTH_ISSUER_URL: TEST_ISSUER,
  AUTH_AUDIENCE: TEST_AUDIENCE,
};

let issuer;
beforeAll(async () => {
  issuer = await createTestIssuer();
});

const requestWith = (headers) => ({ headers });

function expectUnauthorized(response) {
  expect(response.statusCode, response.body).toBe(401);
  const body = response.json();
  expect(errorResponseSchema.safeParse(body).success).toBe(true);
  expect(body.error.code).toBe('UNAUTHORIZED');
  expect(body.error.message).toBe('Authentication is required.');
}

describe('bearerToken', () => {
  it('extracts a compact JWS from a Bearer header', () => {
    expect(bearerToken('Bearer aaa.bbb.ccc')).toBe('aaa.bbb.ccc');
    expect(bearerToken('bearer a-_1.b-_2.c-_3')).toBe('a-_1.b-_2.c-_3');
  });

  it.each([
    ['no header', undefined],
    ['an empty header', ''],
    ['another scheme', 'Basic dXNlcjpwYXNz'],
    ['no token', 'Bearer '],
    ['a token with two parts', 'Bearer aaa.bbb'],
    ['two tokens', 'Bearer aaa.bbb.ccc aaa.bbb.ccc'],
    ['padding', 'Bearer aaa.bbb.ccc='],
    ['repeated headers', ['Bearer aaa.bbb.ccc', 'Bearer aaa.bbb.ccc']],
  ])('returns null for %s', (_case, header) => {
    expect(bearerToken(header)).toBeNull();
  });
});

describe('jwksUrlFor', () => {
  it('locates the JWKS under the issuer', () => {
    expect(jwksUrlFor(TEST_ISSUER).href).toBe(`${TEST_ISSUER}/.well-known/jwks.json`);
  });
});

describe('Supabase auth adapter', () => {
  const adapter = () =>
    createSupabaseAuthAdapter({ issuer: TEST_ISSUER, audience: TEST_AUDIENCE, keySet: issuer.keySet });
  const authenticate = async (token) => adapter().authenticate(requestWith(bearer(token)));

  it('turns a valid ES256 or RS256 token into the actor of its subject', async () => {
    for (const alg of ['ES256', 'RS256']) {
      const actor = await authenticate(await issuer.sign({ sub: SUBJECT }, { alg }));
      expect(actor).toEqual({ id: SUBJECT });
      expect(Object.isFrozen(actor)).toBe(true);
    }
  });

  it('accepts an audience array that includes the expected audience', async () => {
    const token = await issuer.sign({ sub: SUBJECT, aud: ['other', TEST_AUDIENCE] });
    expect(await authenticate(token)).toEqual({ id: SUBJECT });
  });

  it('stores the subject in the lower-case form PostgreSQL returns', async () => {
    const actor = await authenticate(await issuer.sign({ sub: SUBJECT.toUpperCase() }));
    expect(actor).toEqual({ id: SUBJECT });
  });

  it('returns null without a Bearer token', async () => {
    expect(await adapter().authenticate(requestWith({}))).toBeNull();
    expect(await adapter().authenticate(requestWith({ authorization: 'Basic dXNlcjpwYXNz' }))).toBeNull();
  });

  const now = () => Math.floor(Date.now() / 1000);

  it.each([
    ['an expired token', () => issuer.sign({ exp: now() - 60 })],
    ['a token not valid yet', () => issuer.sign({ nbf: now() + 600 })],
    ['a token without exp', () => issuer.sign({ exp: undefined })],
    ['another issuer', () => issuer.sign({ iss: 'https://other-project.supabase.co/auth/v1' })],
    ['an issuer with a trailing slash', () => issuer.sign({ iss: `${TEST_ISSUER}/` })],
    ['another audience', () => issuer.sign({ aud: 'anon' })],
    ['no audience', () => issuer.sign({ aud: undefined })],
    ['no subject', () => issuer.sign({ sub: undefined })],
    ['a subject that is not a UUID', () => issuer.sign({ sub: 'user@example.com' })],
    ['a numeric subject', () => issuer.sign({ sub: 42 })],
    ['an unknown key ID', () => issuer.sign({}, { kid: 'rotated-away' })],
    [
      'a key that is not in the key set',
      async () => issuer.sign({}, { key: (await generateKeyPair('ES256')).privateKey }),
    ],
    [
      'an HS256 token signed with a shared secret',
      () =>
        new SignJWT({ sub: SUBJECT, iss: TEST_ISSUER, aud: TEST_AUDIENCE, exp: now() + 3600 })
          .setProtectedHeader({ alg: 'HS256', kid: 'test-es256' })
          .sign(new TextEncoder().encode('a-shared-secret-of-at-least-32-bytes!')),
    ],
    [
      'an unsigned token (alg none)',
      () =>
        `${new UnsecuredJWT({ sub: SUBJECT, iss: TEST_ISSUER, aud: TEST_AUDIENCE, exp: now() + 3600 }).encode()}x`,
    ],
    [
      'a tampered payload',
      async () => {
        const [header, , signature] = (await issuer.sign({ sub: SUBJECT })).split('.');
        const payload = Buffer.from(
          JSON.stringify({ sub: OTHER_SUBJECT, iss: TEST_ISSUER, aud: TEST_AUDIENCE, exp: now() + 3600 }),
        ).toString('base64url');
        return `${header}.${payload}.${signature}`;
      },
    ],
    ['garbage', () => 'aaa.bbb.ccc'],
  ])('returns null for %s', async (_case, makeToken) => {
    expect(await authenticate(await makeToken())).toBeNull();
  });

  it('accepts only ES256 and RS256, even when a key in the set allows another algorithm', async () => {
    // A JWK without `alg` matches any algorithm of its key type, so only the
    // adapter's allowlist stops a PS256 token signed with this RSA key.
    const { publicKey, privateKey } = await generateKeyPair('PS256');
    const keySet = createLocalJWKSet({ keys: [{ ...(await exportJWK(publicKey)), kid: 'no-alg' }] });
    const lenient = createSupabaseAuthAdapter({ issuer: TEST_ISSUER, audience: TEST_AUDIENCE, keySet });
    const token = await issuer.sign({ sub: SUBJECT }, { alg: 'PS256', kid: 'no-alg', key: privateKey });
    expect(await lenient.authenticate(requestWith(bearer(token)))).toBeNull();
  });

  it('logs why a token was rejected at debug level, without the token', async () => {
    const entries = [];
    const log = { debug: (fields, message) => entries.push({ fields, message }) };
    const token = await issuer.sign({ exp: now() - 60 });
    expect(await adapter().authenticate({ headers: bearer(token), log })).toBeNull();
    expect(entries).toEqual([{ fields: { reason: 'ERR_JWT_EXPIRED' }, message: 'access token rejected' }]);
    expect(JSON.stringify(entries)).not.toContain(token);
  });

  it.each([
    ['a JWKS timeout', () => new errors.JWKSTimeout()],
    ['an invalid JWKS', () => new errors.JWKSInvalid()],
    ['a JWKS HTTP error (plain JOSEError)', () => new errors.JOSEError('Expected 200 OK from the JSON Web Key Set HTTP response')],
    ['an invalid key in the set', () => new errors.JWKInvalid()],
    ['a network failure', () => new TypeError('fetch failed')],
  ])('rethrows %s instead of answering 401', async (_case, makeError) => {
    const failing = createSupabaseAuthAdapter({
      issuer: TEST_ISSUER,
      audience: TEST_AUDIENCE,
      keySet: async () => {
        throw makeError();
      },
    });
    const token = await issuer.sign();
    await expect(failing.authenticate(requestWith(bearer(token)))).rejects.toBeInstanceOf(Error);
  });
});

describe('createAuthAdapter', () => {
  it('uses the Supabase adapter in production', () => {
    const config = testConfig({ NODE_ENV: 'production', ...SUPABASE_ENV, AUTH_ADAPTER: '' });
    expect(createAuthAdapter(config, { keySet: issuer.keySet }).name).toBe('supabase');
  });

  it('uses the Supabase adapter in development and test when chosen', () => {
    for (const NODE_ENV of ['development', 'test']) {
      expect(createAuthAdapter(testConfig({ NODE_ENV, ...SUPABASE_ENV })).name).toBe('supabase');
    }
  });

  it('refuses the dev adapter in production, even when DEV_AUTH_ACTOR_ID is set', () => {
    const config = testConfig({ NODE_ENV: 'production', ...SUPABASE_ENV, AUTH_ADAPTER: 'dev' });
    expect(() => createAuthAdapter(config)).toThrow(/AUTH_ADAPTER/);
  });

  it.each([
    ['AUTH_ISSUER_URL', { AUTH_ISSUER_URL: '' }],
    ['AUTH_AUDIENCE', { AUTH_AUDIENCE: '' }],
  ])('requires %s', (variable, overrides) => {
    for (const NODE_ENV of ['production', 'test']) {
      const config = testConfig({ NODE_ENV, ...SUPABASE_ENV, ...overrides });
      expect(() => createAuthAdapter(config)).toThrow(ConfigError);
      expect(() => createAuthAdapter(config)).toThrow(new RegExp(variable));
    }
  });

  it('requires an https issuer in production only', () => {
    const httpIssuer = { ...SUPABASE_ENV, AUTH_ISSUER_URL: 'http://127.0.0.1:54321/auth/v1' };
    expect(() => createAuthAdapter(testConfig({ NODE_ENV: 'production', ...httpIssuer }))).toThrow(/https/);
    expect(createAuthAdapter(testConfig({ NODE_ENV: 'development', ...httpIssuer })).name).toBe('supabase');
  });

  it('makes buildApp refuse to start in production without the issuer', async () => {
    await expect(
      buildApp({ config: testConfig({ NODE_ENV: 'production' }), logger: false }),
    ).rejects.toBeInstanceOf(ConfigError);
  });
});

describe('/api/v1 with the Supabase adapter', () => {
  let app;
  afterEach(async () => {
    await app?.close();
    app = undefined;
  });

  /** The app with the Supabase adapter and a route that echoes the actor. */
  async function appWith(keySet) {
    const config = testConfig(SUPABASE_ENV);
    return createTestApp({
      env: SUPABASE_ENV,
      authAdapter: createAuthAdapter(config, { keySet }),
      apiModules: [
        async (scope) => {
          scope.get('/whoami', { schema: { response: { 200: whoamiResponse } } }, (request) => ({
            data: { actorId: getActor(request).id },
          }));
        },
      ],
    });
  }

  it('lets a valid token through as its subject', async () => {
    app = await appWith(issuer.keySet);
    const response = await app.inject({
      method: 'GET',
      url: '/api/v1/whoami',
      headers: bearer(await issuer.sign({ sub: SUBJECT })),
    });
    expect(response.statusCode, response.body).toBe(200);
    expect(response.json()).toEqual({ data: { actorId: SUBJECT } });
  });

  it('answers 401 without a token and with an invalid, expired or wrong-audience token', async () => {
    app = await appWith(issuer.keySet);
    const now = Math.floor(Date.now() / 1000);
    const cases = [
      {},
      { authorization: 'Bearer not-a-jwt' },
      bearer(await issuer.sign({ exp: now - 1 })),
      bearer(await issuer.sign({ aud: 'anon' })),
      bearer(await issuer.sign({}, { key: (await generateKeyPair('ES256')).privateKey })),
    ];
    for (const headers of cases) {
      expectUnauthorized(await app.inject({ method: 'GET', url: '/api/v1/whoami', headers }));
    }
  });

  it('answers 500 INTERNAL_ERROR, not 401, when the key set cannot be loaded', async () => {
    app = await appWith(async () => {
      throw new errors.JWKSTimeout();
    });
    const response = await app.inject({
      method: 'GET',
      url: '/api/v1/whoami',
      headers: bearer(await issuer.sign()),
    });
    expect(response.statusCode).toBe(500);
    expect(response.json().error.code).toBe('INTERNAL_ERROR');
  });
});

describe('remote JWKS', () => {
  let server;
  let origin;
  let jwksRequests = 0;

  /** `/<mode>/auth/v1/.well-known/jwks.json`: `ok`, `hang` (no answer), `down` (503), `html` (200, not JSON), `invalid` (200, not a key set). */
  const issuerFor = (mode) => `${origin}/${mode}/auth/v1`;

  beforeAll(async () => {
    server = createServer((request, response) => {
      const mode = /^\/(\w+)\/auth\/v1\/\.well-known\/jwks\.json$/.exec(request.url)?.[1];
      if (mode === 'ok') {
        jwksRequests += 1;
        response.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(issuer.jwks));
      } else if (mode === 'hang') {
        request.on('close', () => response.destroy()); // never answers
      } else if (mode === 'down') {
        response.writeHead(503, { 'content-type': 'text/plain' }).end('Service Unavailable');
      } else if (mode === 'html') {
        response.writeHead(200, { 'content-type': 'text/html' }).end('<html>maintenance</html>');
      } else if (mode === 'invalid') {
        response.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ keys: 'none' }));
      } else {
        response.writeHead(404).end();
      }
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    origin = `http://127.0.0.1:${server.address().port}`;
  });
  afterAll(() => new Promise((resolve) => server.close(resolve)));

  const adapterFor = (issuerUrl) => createAuthAdapter(testConfig({ ...SUPABASE_ENV, AUTH_ISSUER_URL: issuerUrl }));

  it('gives up on a JWKS that does not answer after JWKS_TIMEOUT_MS', async () => {
    const token = await issuer.sign({ iss: issuerFor('hang') });
    const start = performance.now();
    await expect(adapterFor(issuerFor('hang')).authenticate(requestWith(bearer(token)))).rejects.toBeInstanceOf(
      errors.JWKSTimeout,
    );
    const elapsed = performance.now() - start;
    expect(elapsed).toBeGreaterThan(JWKS_TIMEOUT_MS - 100);
    expect(elapsed).toBeLessThan(JWKS_TIMEOUT_MS + 1000);
  }, 10_000);

  it('fetches the issuer JWKS once and verifies tokens against it', async () => {
    const adapter = adapterFor(issuerFor('ok'));
    for (const alg of ['ES256', 'RS256']) {
      const token = await issuer.sign({ iss: issuerFor('ok'), sub: SUBJECT }, { alg });
      expect(await adapter.authenticate(requestWith(bearer(token)))).toEqual({ id: SUBJECT });
    }
    expect(jwksRequests).toBe(1);
  });

  const failures = [
    ['answers 503', () => issuerFor('down')],
    ['answers 200 with a body that is not JSON', () => issuerFor('html')],
    ['answers 200 with JSON that is not a key set', () => issuerFor('invalid')],
    ['is not found (wrong issuer path)', () => issuerFor('missing')],
    ['cannot be reached', () => 'http://127.0.0.1:9/auth/v1'],
  ];

  it.each(failures)('rethrows, never returns null, when the JWKS %s', async (_case, issuerUrl) => {
    const token = await issuer.sign({ iss: issuerUrl() });
    const outcome = await adapterFor(issuerUrl())
      .authenticate(requestWith(bearer(token)))
      .then((actor) => ({ actor }), (error) => ({ error }));
    expect(outcome).not.toHaveProperty('actor');
    expect(outcome.error).toBeInstanceOf(Error);
  });

  it.each(failures)('answers 500 INTERNAL_ERROR, not 401, when the JWKS %s', async (_case, issuerUrl) => {
    const env = { ...SUPABASE_ENV, AUTH_ISSUER_URL: issuerUrl() };
    const app = await createTestApp({ env, readinessChecks: [] });
    try {
      const response = await app.inject({
        method: 'GET',
        url: '/api/v1/projects',
        headers: bearer(await issuer.sign({ iss: issuerUrl() })),
      });
      expect(response.statusCode, response.body).toBe(500);
      expect(response.json().error.code).toBe('INTERNAL_ERROR');
    } finally {
      await app.close();
    }
  });
});

describe.skipIf(!TEST_DATABASE_URL)('owner scoping by token subject (D-013)', () => {
  const db = TEST_DATABASE_URL ? createDbClient({ connectionString: TEST_DATABASE_URL }) : undefined;
  let app;

  const cleanUp = async () => {
    const owners = { ownerId: { in: [SUBJECT, OTHER_SUBJECT] } };
    await db.task.deleteMany({ where: owners });
    await db.project.deleteMany({ where: owners });
  };

  beforeEach(async () => {
    await cleanUp();
    app = await createTestApp({
      env: SUPABASE_ENV,
      authAdapter: createAuthAdapter(testConfig(SUPABASE_ENV), { keySet: issuer.keySet }),
    });
  });
  afterEach(() => app?.close());
  afterAll(async () => {
    await cleanUp();
    await db?.$disconnect();
  });

  async function as(subject) {
    const headers = bearer(await issuer.sign({ sub: subject }));
    return (method, url, payload) =>
      app.inject({ method, url: `/api/v1${url}`, headers, ...(payload === undefined ? {} : { payload }) });
  }

  it("treats another subject's records exactly like missing ones", async () => {
    const owner = await as(SUBJECT);
    const stranger = await as(OTHER_SUBJECT);

    const project = (await owner('POST', '/projects', { name: 'Owned by the first subject' })).json().data;
    const task = (await owner('POST', '/tasks', { title: 'Owned task', projectId: project.id })).json().data;
    expect(project.id).toBeDefined();
    expect(task.id).toBeDefined();
    expect((await db.project.findUnique({ where: { id: project.id } })).ownerId).toBe(SUBJECT);

    const expectError = (response, status, code) => {
      expect(response.statusCode, response.body).toBe(status);
      expect(response.json().error.code).toBe(code);
    };
    expectError(await stranger('GET', `/projects/${project.id}`), 404, 'RESOURCE_NOT_FOUND');
    expectError(await stranger('PATCH', `/projects/${project.id}`, { name: 'Taken' }), 404, 'RESOURCE_NOT_FOUND');
    expectError(await stranger('POST', `/projects/${project.id}/archive`), 404, 'RESOURCE_NOT_FOUND');
    expectError(await stranger('GET', `/tasks/${task.id}`), 404, 'RESOURCE_NOT_FOUND');
    expectError(await stranger('POST', `/tasks/${task.id}/archive`), 404, 'RESOURCE_NOT_FOUND');
    expectError(await stranger('POST', '/tasks', { title: 'X', projectId: project.id }), 404, 'PROJECT_NOT_FOUND');

    const strangerProjects = (await stranger('GET', '/projects')).json();
    expect(strangerProjects.data.map(({ id }) => id)).not.toContain(project.id);
    const strangerTasks = (await stranger('GET', '/tasks')).json();
    expect(strangerTasks.data.map(({ id }) => id)).not.toContain(task.id);

    // The owner's records are untouched.
    const reread = (await owner('GET', `/projects/${project.id}`)).json().data;
    expect(reread).toMatchObject({ name: 'Owned by the first subject', status: 'active' });
    expect((await owner('GET', `/tasks/${task.id}`)).statusCode).toBe(200);
  });
});
