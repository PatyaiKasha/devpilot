// Smoke test of the web shell (S0 exit): every MVP route renders inside the
// AppShell, the sidebar navigates between them, and the theme survives a
// reload. Runs against a production build (see playwright.config.js).
import { expect, test } from '@playwright/test';

import { API_BASE_URL } from './servers.js';

// The project pages load their project from the API, so the smoke test
// creates one (a unique name: the `_test` database is shared between runs).
const PROJECT_NAME = `Smoke project ${Date.now()}`;
let projectId;

test.beforeAll(async ({ request }) => {
  const response = await request.post(`${API_BASE_URL}/projects`, { data: { name: PROJECT_NAME } });
  expect(response.status()).toBe(201);
  projectId = (await response.json()).data.id;
});

/**
 * Every MVP route (MVP plan §7): its path, its <h1> and its document title
 * (default: the <h1>). `{id}` stands for the project created above.
 */
const ROUTES = [
  ['/', 'Overview'],
  ['/projects', 'Projects'],
  ['/projects/new', 'New project'],
  ['/projects/{id}', PROJECT_NAME],
  ['/projects/{id}/tasks', PROJECT_NAME, `Tasks · ${PROJECT_NAME}`],
  ['/projects/{id}/knowledge', PROJECT_NAME, `Knowledge · ${PROJECT_NAME}`],
  ['/projects/{id}/settings', 'Project settings', `Settings · ${PROJECT_NAME}`],
  ['/tasks', 'Tasks'],
  ['/agents', 'Agents'],
  ['/models', 'AI Models'],
  ['/tools', 'AI Tools'],
  ['/knowledge', 'Knowledge Hub'],
];

/** Sidebar items, in order. */
const NAV_ITEMS = [
  ['Overview', '/'],
  ['Projects', '/projects'],
  ['Tasks', '/tasks'],
  ['Agents', '/agents'],
  ['AI Models', '/models'],
  ['AI Tools', '/tools'],
  ['Knowledge Hub', '/knowledge'],
];

/** Fails the test on any uncaught page error or console error. */
function collectErrors(page) {
  const errors = [];
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console: ${message.text()}`);
  });
  return errors;
}

for (const [route, heading, title = heading] of ROUTES) {
  test(`renders ${route} inside the shell`, async ({ page }) => {
    const errors = collectErrors(page);
    const response = await page.goto(route.replace('{id}', projectId));
    expect(response?.status()).toBe(200);

    await expect(page).toHaveTitle(`${title} · DevPilot`);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(heading);
    await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Breadcrumb' })).toBeVisible();
    await expect(page.getByRole('main')).toBeVisible();
    expect(errors).toEqual([]);
  });
}

test('answers unknown routes with the 404 page inside the shell', async ({ page }) => {
  const response = await page.goto('/does-not-exist');
  expect(response?.status()).toBe(404);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Page not found');
  await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible();
});

test('the sidebar lists exactly the MVP routes and navigates between them', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto('/');
  const nav = page.getByRole('navigation', { name: 'Main' });
  await expect(nav.getByRole('link')).toHaveText(NAV_ITEMS.map(([label]) => label));

  for (const [label, path] of NAV_ITEMS) {
    const link = nav.getByRole('link', { name: label });
    await link.click();
    await expect(page).toHaveURL(path);
    await expect(link).toHaveAttribute('aria-current', 'page');
  }
  expect(errors).toEqual([]);
});

test('keeps the chosen theme across a reload', async ({ page }) => {
  await page.goto('/');
  const html = page.locator('html');

  await page.getByRole('radio', { name: 'Dark theme' }).check({ force: true });
  await expect(html).toHaveAttribute('data-theme', 'dark');

  await page.reload();
  await expect(html).toHaveAttribute('data-theme', 'dark');
  await expect(page.getByRole('radio', { name: 'Dark theme' })).toBeChecked();
});
