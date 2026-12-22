import { errorResponseSchema } from '@devpilot/contracts';
import { afterEach, describe, expect, it } from 'vitest';

import { createAuthAdapter } from '../src/auth/auth-adapter.js';
import { LOCAL_ACTOR_ID } from '../src/auth/local-auth-adapter.js';
import { isUuid } from '../src/common/ids.js';
import { isLoopbackAddress, isLoopbackHostHeader } from '../src/common/loopback.js';
import { ConfigError } from '../src/config/env.js';
import { getActor } from '../src/plugins/auth-plugin.js';
import { createTestApp, testConfig } from './helpers.js';

const WEB_ORIGIN = 'http://localhost:3000';
const LOCAL_ENV = { NODE_ENV: 'production', AUTH_ADAPTER: 'local', WEB_ORIGIN };

let app;
afterEach(async () => {
  await app?.close();
  app = undefined;
});

describe('local auth adapter', () => {
  it('runs in production, only when chosen, as one fixed actor', async () => {
    const adapter = createAuthAdapter(testConfig(LOCAL_ENV));
    expect(adapter.name).toBe('local');
    expect(await adapter.authenticate({ headers: {} })).toEqual({ id: LOCAL_ACTOR_ID });
    expect(isUuid(LOCAL_ACTOR_ID)).toBe(true);
  });

  it.each(['0.0.0.0', '::', '192.168.1.10', '10.0.0.1', '128.0.0.1', 'localhost', '127.0.0.1.example.com'])(
    'refuses API_HOST=%s',
    (API_HOST) => {
      for (const NODE_ENV of ['development', 'production']) {
        const config = testConfig({ ...LOCAL_ENV, NODE_ENV, API_HOST });
        expect(() => createAuthAdapter(config)).toThrow(ConfigError);
        expect(() => createAuthAdapter(config)).toThrow(/API_HOST/);
      }
    },
  );

  it('refuses to run behind a proxy', () => {
    expect(() => createAuthAdapter(testConfig({ ...LOCAL_ENV, TRUST_PROXY: 'loopback' }))).toThrow(/TRUST_PROXY/);
  });
});

describe('loopback checks', () => {
  it.each(['127.0.0.1', '127.1.2.3', '::1'])('%s is a loopback address', (address) => {
    expect(isLoopbackAddress(address)).toBe(true);
  });

  it.each(['localhost', 'localhost:4000', '127.0.0.1:4000', '[::1]:4000', 'LOCALHOST:4000'])(
    'Host %s names this computer',
    (host) => {
      expect(isLoopbackHostHeader(host)).toBe(true);
    },
  );

  it.each([
    undefined,
    '',
    'example.com',
    'localhost.example.com',
    '127.0.0.1.example.com:4000',
    'localhost@example.com',
    'example.com/localhost',
    '192.168.1.10:4000',
    '0.0.0.0:4000',
    'localhost:port',
  ])('Host %s does not', (host) => {
    expect(isLoopbackHostHeader(host)).toBe(false);
  });
});

describe('access to an API with the local adapter', () => {
  let writes;

  /** The real app with one route that reads and one that writes. */
  async function localApp(env = LOCAL_ENV) {
    writes = 0;
    return createTestApp({
      env,
      readinessChecks: [],
      apiModules: [],
      extend: async (instance) => {
        instance.get('/probe', () => ({ ok: true }));
        instance.post('/probe', () => {
          writes += 1;
          return { ok: true };
        });
      },
    });
  }

  function expectForbidden(response) {
    expect(response.statusCode).toBe(403);
    const body = response.json();
    expect(errorResponseSchema.safeParse(body).success).toBe(true);
    expect(body.error.code).toBe('FORBIDDEN');
  }

  it('serves the web app and clients without an Origin', async () => {
    app = await localApp();
    const fromWeb = await app.inject({ method: 'POST', url: '/probe', headers: { host: '127.0.0.1:4000', origin: WEB_ORIGIN } });
    expect(fromWeb.statusCode).toBe(200);
    expect(fromWeb.headers['access-control-allow-origin']).toBe(WEB_ORIGIN);
    expect((await app.inject({ url: '/probe', headers: { host: 'localhost:4000' } })).statusCode).toBe(200);
    expect((await app.inject({ url: '/health/ready', headers: { host: '127.0.0.1:4000' } })).statusCode).toBe(200);
  });

  it('answers 403 to a Host that is not a loopback name', async () => {
    app = await localApp();
    for (const url of ['/probe', '/health/live', '/api/v1/projects', '/nope']) {
      expectForbidden(await app.inject({ url, headers: { host: 'rebound.example.com:4000' } }));
    }
    expectForbidden(
      await app.inject({ url: '/probe', headers: { host: 'rebound.example.com', 'x-forwarded-host': 'localhost' } }),
    );
  });

  it.each(['https://evil.example.com', 'http://localhost:3001', 'null'])(
    'answers 403 to Origin %s before anything is written',
    async (origin) => {
      app = await localApp();
      // text/plain is a "simple" request: browsers send it without a preflight.
      const headers = { host: '127.0.0.1:4000', origin, 'content-type': 'text/plain' };
      expectForbidden(await app.inject({ method: 'POST', url: '/probe', headers, payload: '{}' }));
      expectForbidden(await app.inject({ method: 'GET', url: '/probe', headers }));
      expect(writes).toBe(0);
    },
  );

  it('answers the preflight of the web app only', async () => {
    app = await localApp();
    const preflight = (origin) =>
      app.inject({
        method: 'OPTIONS',
        url: '/probe',
        headers: { host: '127.0.0.1:4000', origin, 'access-control-request-method': 'PATCH' },
      });
    expect((await preflight(WEB_ORIGIN)).statusCode).toBe(204);
    expectForbidden(await preflight('https://evil.example.com'));
  });

  it('does not restrict the other adapters', async () => {
    app = await localApp({});
    const response = await app.inject({ url: '/probe', headers: { host: 'api.example.com', origin: 'https://x.example.com' } });
    expect(response.statusCode).toBe(200);
  });

  it('gives handlers the local actor', async () => {
    app = await createTestApp({
      env: LOCAL_ENV,
      apiModules: [
        async (scope) => {
          const { z } = await import('zod');
          scope.get(
            '/whoami',
            { schema: { response: { 200: z.strictObject({ actorId: z.string() }) } } },
            (request) => ({ actorId: getActor(request).id }),
          );
        },
      ],
    });
    const response = await app.inject({ url: '/api/v1/whoami' });
    expect(response.json()).toEqual({ actorId: LOCAL_ACTOR_ID });
  });
});
