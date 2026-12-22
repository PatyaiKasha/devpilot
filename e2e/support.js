// Helpers shared by the E2E specs.
import { expect } from '@playwright/test';

import { API_BASE_URL, API_ORIGIN, EMPTY_API_ORIGIN, WEB_ORIGIN } from './servers.js';

/**
 * Collects every uncaught page error and console error; a journey ends with
 * `expect(errors).toEqual([])`.
 */
export function collectErrors(page) {
  const errors = [];
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console: ${message.text()}`);
  });
  return errors;
}

/** Creates a record through the API (`POST /<collection>`) and returns it. */
export async function createRecord(request, collection, data) {
  const response = await request.post(`${API_BASE_URL}/${collection}`, { data });
  expect(response.status(), await response.text()).toBe(201);
  return (await response.json()).data;
}

/** Reads `GET <path>` from the API and returns its `data`. */
export async function readData(request, path) {
  const response = await request.get(`${API_BASE_URL}${path}`);
  expect(response.status(), await response.text()).toBe(200);
  return (await response.json()).data;
}

/** Sends the page's API requests to the API of the empty workspace (playwright.config.js). */
export async function useEmptyWorkspace(page) {
  await page.route(`${API_ORIGIN}/**`, (route) =>
    route.continue({ url: route.request().url().replace(API_ORIGIN, EMPTY_API_ORIGIN) }),
  );
}

/**
 * Answers matching API requests with an error in the contract envelope (§5).
 * The other methods of the same address reach the API. Undo it with
 * `page.unroute(url)`.
 */
export async function failRequests(page, url, { method = 'GET', status = 500, code = 'INTERNAL_ERROR' } = {}) {
  await page.route(url, (route) => {
    if (route.request().method() !== method) return route.fallback();
    return route.fulfill({
      status,
      contentType: 'application/json',
      headers: { 'access-control-allow-origin': WEB_ORIGIN },
      body: JSON.stringify({ error: { code, message: 'Simulated by the E2E test.', requestId: 'req_e2e_simulated' } }),
    });
  });
}
