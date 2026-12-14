// Smoke test of the running API process (S0 exit): health, the 404 error
// envelope with the request ID, and CORS for the web origin, over real HTTP
// and from the browser. 401 needs an auth adapter without an actor, which the
// dev adapter never is: apps/api/test/auth.test.js covers it in-process.
import { errorResponseSchema } from '@devpilot/contracts';
import { expect, test } from '@playwright/test';

import { API_BASE_URL, API_ORIGIN, WEB_ORIGIN } from './servers.js';

test('serves health outside /api/v1 with a request ID', async ({ request }) => {
  for (const path of ['/health/live', '/health/ready']) {
    const response = await request.get(`${API_ORIGIN}${path}`);
    expect(response.status()).toBe(200);
    expect(response.headers()['x-request-id']).toMatch(/^req_/);
  }
});

test('answers an unknown /api/v1 route with the contract error envelope', async ({ request }) => {
  const response = await request.get(`${API_BASE_URL}/does-not-exist`, {
    headers: { 'X-Request-Id': 'e2e-smoke-1' },
  });
  expect(response.status()).toBe(404);
  expect(response.headers()['content-type']).toMatch(/^application\/json/);
  expect(response.headers()['x-request-id']).toBe('e2e-smoke-1');

  const body = await response.json();
  expect(errorResponseSchema.safeParse(body).success).toBe(true);
  expect(body.error).toMatchObject({ code: 'RESOURCE_NOT_FOUND', requestId: 'e2e-smoke-1' });
});

test('the web origin can call the API and read the request ID (CORS)', async ({ page }) => {
  await page.goto('/');
  const result = await page.evaluate(async (url) => {
    const response = await fetch(url);
    return {
      status: response.status,
      requestId: response.headers.get('x-request-id'),
      body: await response.json(),
    };
  }, `${API_BASE_URL}/does-not-exist`);

  expect(page.url().startsWith(WEB_ORIGIN)).toBe(true);
  expect(result.status).toBe(404);
  expect(result.requestId).toMatch(/^req_/);
  expect(result.body.error.requestId).toBe(result.requestId);
});
