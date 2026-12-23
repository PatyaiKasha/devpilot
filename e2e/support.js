// Helpers shared by the E2E specs.
import { AxeBuilder } from '@axe-core/playwright';
import { expect } from '@playwright/test';

import { API_BASE_URL, API_ORIGIN, EMPTY_API_ORIGIN, LOCAL_API_ORIGIN, WEB_ORIGIN } from './servers.js';

/* global document, getComputedStyle -- used in functions that run in the page */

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
export async function createRecord(request, collection, data, { baseUrl = API_BASE_URL } = {}) {
  const response = await request.post(`${baseUrl}/${collection}`, { data });
  expect(response.status(), await response.text()).toBe(201);
  return (await response.json()).data;
}

/** Reads `GET <path>` from the API and returns its `data`. */
export async function readData(request, path) {
  const response = await request.get(`${API_BASE_URL}${path}`);
  expect(response.status(), await response.text()).toBe(200);
  return (await response.json()).data;
}

const sendTo = (page, origin) =>
  page.route(`${API_ORIGIN}/**`, (route) => route.continue({ url: route.request().url().replace(API_ORIGIN, origin) }));

/** Sends the page's API requests to the API of the empty workspace (playwright.config.js). */
export const useEmptyWorkspace = (page) => sendTo(page, EMPTY_API_ORIGIN);

/** Sends the page's API requests to the API of the local installation, whose executions the worker runs. */
export const useLocalInstallation = (page) => sendTo(page, LOCAL_API_ORIGIN);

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

const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
// Experimental in axe-core: it wants "Open tasks: 3" to repeat the visible text in its visual order ("3 Open tasks").
const DISABLED_RULES = ['label-content-name-mismatch'];
/** Desktop widths narrower than Playwright's default 1280: a small laptop and half a wide screen. */
const WIDTHS = [1024, 800];

/** What sticks out of the page to the right: the page's own sideways scroll, and the elements that cause it. */
function measureOverflow() {
  const limit = document.documentElement.clientWidth;
  // Wide tables and code scroll inside their own box.
  const insideOwnBox = (element) => {
    for (let box = element.parentElement; box && box !== document.body; box = box.parentElement) {
      if (getComputedStyle(box).overflowX !== 'visible') return true;
    }
    return false;
  };
  return {
    pageScroll: document.documentElement.scrollWidth - limit,
    elements: [...document.body.querySelectorAll('*')]
      .filter((element) => element.getBoundingClientRect().right > limit + 1 && !insideOwnBox(element))
      .map((element) => element.outerHTML.slice(0, 120)),
  };
}

/**
 * Automated accessibility rules in both themes, and no sideways scroll at
 * narrower desktop widths, for the screen the page shows.
 */
export async function expectAccessible(page) {
  const viewport = page.viewportSize();
  for (const theme of ['light', 'dark']) {
    await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
    const { violations } = await new AxeBuilder({ page }).withTags(WCAG_TAGS).disableRules(DISABLED_RULES).analyze();
    const found = violations.flatMap(({ id, nodes }) => nodes.map((node) => `${id}: ${node.html} ${node.failureSummary}`));
    expect.soft(found, `${theme} theme`).toEqual([]);
  }

  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 720 });
    expect.soft(await page.evaluate(measureOverflow), `at ${width}px`).toEqual({ pageScroll: 0, elements: [] });
  }
  await page.setViewportSize(viewport);
}
