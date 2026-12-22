// Rate limiting of `/api/v1` (issue #55): limits per client IP, before
// authentication, with a separate one for search.
import { errorResponseSchema } from '@devpilot/contracts';
import { z } from 'zod';
import { afterEach, describe, expect, it } from 'vitest';

import { SEARCH_RATE_LIMIT } from '../src/plugins/rate-limit-plugin.js';
import { createTestApp } from './helpers.js';

const LIMITS = { RATE_LIMIT_MAX: '3', RATE_LIMIT_SEARCH_MAX: '2' };
const okResponse = z.strictObject({ data: z.string() });

let app;
let authCalls;
afterEach(async () => {
  await app?.close();
  app = undefined;
});

/** The app with low limits, two test routes and an adapter that counts its calls. */
async function limitedApp({ env = {}, authenticated = true } = {}) {
  authCalls = 0;
  return createTestApp({
    env: { ...LIMITS, ...env },
    authAdapter: {
      name: 'counting',
      authenticate: async () => {
        authCalls += 1;
        return authenticated ? { id: '00000000-0000-4000-8000-000000000001' } : null;
      },
    },
    apiModules: [
      async (scope) => {
        const schema = { response: { 200: okResponse } };
        scope.get('/plain', { schema }, () => ({ data: 'ok' }));
        scope.get('/costly', { schema, config: SEARCH_RATE_LIMIT }, () => ({ data: 'ok' }));
      },
    ],
  });
}

const get = (url, options = {}) => app.inject({ method: 'GET', url, ...options });

async function statuses(count, url, options) {
  const result = [];
  for (let index = 0; index < count; index += 1) result.push((await get(url, options)).statusCode);
  return result;
}

describe('rate limiting', () => {
  it('answers 429 RATE_LIMITED with Retry-After above the limit', async () => {
    app = await limitedApp({ env: { WEB_ORIGIN: 'http://localhost:3000' } });
    expect(await statuses(3, '/api/v1/plain')).toEqual([200, 200, 200]);

    const response = await get('/api/v1/plain', { headers: { origin: 'http://localhost:3000' } });
    expect(response.statusCode).toBe(429);
    const body = response.json();
    expect(errorResponseSchema.safeParse(body).success).toBe(true);
    expect(body.error).toMatchObject({ code: 'RATE_LIMITED', message: 'Too many requests.' });
    expect(body.error.requestId).toBe(response.headers['x-request-id']);
    expect(Number(response.headers['retry-after'])).toBeGreaterThan(0);
    expect(Number(response.headers['retry-after'])).toBeLessThanOrEqual(60);
    // The browser app must be able to read the error.
    expect(response.headers['access-control-allow-origin']).toBe('http://localhost:3000');
  });

  it('counts unauthenticated requests and refuses them before the token check', async () => {
    app = await limitedApp({ authenticated: false });
    expect(await statuses(5, '/api/v1/plain')).toEqual([401, 401, 401, 429, 429]);
    expect(authCalls).toBe(3);
  });

  it('counts unknown paths', async () => {
    app = await limitedApp();
    expect(await statuses(4, '/api/v1/nope')).toEqual([404, 404, 404, 429]);
  });

  it('counts search separately, with its own limit', async () => {
    app = await limitedApp();
    expect(await statuses(3, '/api/v1/costly')).toEqual([200, 200, 429]);
    expect(await statuses(4, '/api/v1/plain')).toEqual([200, 200, 200, 429]);
  });

  it('puts the real search route under the search limit', async () => {
    app = await createTestApp({ env: LIMITS });
    // Without `q` the request is rejected before any query.
    expect(await statuses(3, '/api/v1/search')).toEqual([400, 400, 429]);
  });

  it('never limits health endpoints or CORS preflights', async () => {
    app = await limitedApp({ env: { WEB_ORIGIN: 'http://localhost:3000' } });
    expect(new Set(await statuses(6, '/health/live'))).toEqual(new Set([200]));
    for (let index = 0; index < 6; index += 1) {
      const preflight = await app.inject({
        method: 'OPTIONS',
        url: '/api/v1/plain',
        headers: { origin: 'http://localhost:3000', 'access-control-request-method': 'GET' },
      });
      expect(preflight.statusCode).toBe(204);
    }
  });

  it('limits each client IP on its own', async () => {
    app = await limitedApp();
    expect(await statuses(4, '/api/v1/plain', { remoteAddress: '192.0.2.1' })).toEqual([200, 200, 200, 429]);
    expect(await statuses(1, '/api/v1/plain', { remoteAddress: '192.0.2.2' })).toEqual([200]);
  });
});

describe('client IP behind a proxy', () => {
  /** Four requests, each with another address in X-Forwarded-For. */
  async function withForwardedFor(headerFor) {
    const result = [];
    for (let index = 1; index <= 4; index += 1) {
      result.push((await get('/api/v1/plain', { headers: { 'x-forwarded-for': headerFor(index) } })).statusCode);
    }
    return result;
  }

  it('ignores X-Forwarded-For by default, so it cannot dodge the limit', async () => {
    app = await limitedApp();
    expect(await withForwardedFor((index) => `203.0.113.${index}`)).toEqual([200, 200, 200, 429]);
  });

  it('ignores X-Forwarded-For from a peer that is not a listed proxy', async () => {
    app = await limitedApp({ env: { TRUST_PROXY: '10.0.0.0/8' } });
    expect(await withForwardedFor((index) => `203.0.113.${index}`)).toEqual([200, 200, 200, 429]);
  });

  it('uses the address added by a trusted proxy, not one the client claims', async () => {
    app = await limitedApp({ env: { TRUST_PROXY: 'loopback' } });
    expect(await withForwardedFor((index) => `203.0.113.${index}`)).toEqual([200, 200, 200, 200]);
    // The proxy appends the real address; what stands before it is the client's claim.
    expect(await withForwardedFor((index) => `203.0.113.${index}, 198.51.100.7`)).toEqual([200, 200, 200, 429]);
  });
});
