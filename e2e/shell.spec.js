// Smoke test of the web shell (S0 exit): every MVP route renders inside the
// AppShell, the sidebar navigates between them, and the theme survives a
// reload. Runs against a production build (see playwright.config.js).
import { expect, test } from '@playwright/test';

const PROJECT_ID = '00000000-0000-4000-8000-00000000abcd';

/** Every MVP route (MVP plan §7) and the title of its page. */
const ROUTES = [
  ['/', 'Overview'],
  ['/projects', 'Projects'],
  ['/projects/new', 'New project'],
  [`/projects/${PROJECT_ID}`, 'Project'],
  [`/projects/${PROJECT_ID}/tasks`, 'Project tasks'],
  [`/projects/${PROJECT_ID}/knowledge`, 'Project knowledge'],
  [`/projects/${PROJECT_ID}/settings`, 'Project settings'],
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

for (const [path, title] of ROUTES) {
  test(`renders ${path} inside the shell`, async ({ page }) => {
    const errors = collectErrors(page);
    const response = await page.goto(path);
    expect(response?.status()).toBe(200);

    await expect(page).toHaveTitle(`${title} · DevPilot`);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(title);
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
