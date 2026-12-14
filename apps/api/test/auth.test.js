import { errorResponseSchema } from '@devpilot/contracts';
import { afterEach, describe, expect, it } from 'vitest';

import { createAuthAdapter } from '../src/auth/auth-adapter.js';
import { createDevAuthAdapter } from '../src/auth/dev-auth-adapter.js';
import { buildApp } from '../src/app.js';
import { ConfigError } from '../src/config/env.js';
import authPlugin, { getActor } from '../src/plugins/auth-plugin.js';
import { createTestApp, TEST_ACTOR_ID, testConfig } from './helpers.js';

let app;
afterEach(async () => {
  await app?.close();
  app = undefined;
});

const anonymousAdapter = Object.freeze({ name: 'anonymous', authenticate: async () => null });

function expectUnauthorized(response) {
  expect(response.statusCode).toBe(401);
  const body = response.json();
  expect(errorResponseSchema.safeParse(body).success).toBe(true);
  expect(body.error.code).toBe('UNAUTHORIZED');
  expect(body.error.requestId).toBe(response.headers['x-request-id']);
}

describe('createAuthAdapter', () => {
  it('uses the dev adapter in development and test', () => {
    for (const NODE_ENV of ['development', 'test']) {
      expect(createAuthAdapter(testConfig({ NODE_ENV })).name).toBe('dev');
    }
  });

  it('refuses production, even when DEV_AUTH_ACTOR_ID is set', () => {
    expect(() => createAuthAdapter(testConfig({ NODE_ENV: 'production' }))).toThrow(ConfigError);
  });

  it('requires DEV_AUTH_ACTOR_ID outside production', () => {
    const config = testConfig({ DEV_AUTH_ACTOR_ID: '' });
    expect(() => createAuthAdapter(config)).toThrow(/DEV_AUTH_ACTOR_ID/);
  });

  it('makes buildApp refuse to start in production', async () => {
    await expect(
      buildApp({ config: testConfig({ NODE_ENV: 'production' }), logger: false }),
    ).rejects.toBeInstanceOf(ConfigError);
  });
});

describe('dev auth adapter', () => {
  it('returns the fixed actor for any request, whatever its headers', async () => {
    const adapter = createDevAuthAdapter({ actorId: TEST_ACTOR_ID });
    const actor = await adapter.authenticate({ headers: { authorization: 'Bearer other' } });
    expect(actor).toEqual({ id: TEST_ACTOR_ID });
    expect(Object.isFrozen(actor)).toBe(true);
  });
});

describe('auth plugin', () => {
  /** An authenticated scope like `/api/v1`, with a route that echoes the actor. */
  function protectedScope(adapter) {
    return async function scope(instance) {
      await instance.register(authPlugin, { adapter });
      instance.get('/whoami', (request) => ({ data: { actorId: getActor(request).id } }));
    };
  }

  it('passes the actor to handlers', async () => {
    app = await createTestApp({
      extend: (instance, _options, done) => {
        instance.register(protectedScope(createDevAuthAdapter({ actorId: TEST_ACTOR_ID })), {
          prefix: '/scope',
        });
        done();
      },
    });
    const response = await app.inject({ method: 'GET', url: '/scope/whoami' });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ data: { actorId: TEST_ACTOR_ID } });
  });

  it('answers 401 UNAUTHORIZED before the handler when there is no actor', async () => {
    let called = false;
    app = await createTestApp({
      extend: async (instance) => {
        await instance.register(
          async (scope) => {
            await scope.register(authPlugin, { adapter: anonymousAdapter });
            scope.get('/whoami', () => {
              called = true;
              return { data: {} };
            });
          },
          { prefix: '/scope' },
        );
      },
    });
    expectUnauthorized(await app.inject({ method: 'GET', url: '/scope/whoami' }));
    expect(called).toBe(false);
  });

  it('getActor fails loudly outside an authenticated scope', () => {
    expect(() => getActor({ actor: null })).toThrow(/unauthenticated/);
  });
});

describe('/api/v1 protection', () => {
  it('rejects every /api/v1 path with 401 when there is no actor', async () => {
    app = await createTestApp({ authAdapter: anonymousAdapter });
    for (const url of ['/api/v1', '/api/v1/projects', '/api/v1/projects/abc']) {
      expectUnauthorized(await app.inject({ method: 'GET', url }));
    }
    expectUnauthorized(await app.inject({ method: 'POST', url: '/api/v1/tasks', payload: {} }));
  });

  it('answers 404 for unknown /api/v1 paths once authenticated', async () => {
    app = await createTestApp();
    const response = await app.inject({ method: 'GET', url: '/api/v1/nope' });
    expect(response.statusCode).toBe(404);
    expect(response.json().error.code).toBe('RESOURCE_NOT_FOUND');
  });

  it('leaves health endpoints public', async () => {
    app = await createTestApp({ authAdapter: anonymousAdapter, readinessChecks: [] });
    expect((await app.inject({ method: 'GET', url: '/health/live' })).statusCode).toBe(200);
    expect((await app.inject({ method: 'GET', url: '/health/ready' })).statusCode).toBe(200);
  });
});
