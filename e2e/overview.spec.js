// S3 journey (ROADMAP S3, MVP plan Epic 5): change a task status → the
// Overview counts change, through the real web app and API.
//
// The counts cover every record of the E2E actor in the shared `_test`
// database, so this spec runs in its own Playwright project after the
// others (playwright.config.js): nothing else writes while it compares
// counts before and after.
import { expect, test } from '@playwright/test';

import { API_BASE_URL } from './servers.js';

/** Fails the test on any uncaught page error or console error. */
function collectErrors(page) {
  const errors = [];
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console: ${message.text()}`);
  });
  return errors;
}

/** A count link of the Overview, by its accessible name "<label>: <count>". */
function countLink(scope, label) {
  return scope.getByRole('link', { name: new RegExp(`^${label}: \\d+$`) });
}

/** Reads the Overview counts this journey follows. */
async function readCounts(page) {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Overview');
  const metrics = page.getByRole('list', { name: 'Metrics' });
  const byStatus = page.getByRole('list', { name: 'Tasks by status' });
  const links = {
    open: countLink(metrics, 'Open tasks'),
    completed: countLink(metrics, 'Completed tasks'),
    inProgress: countLink(byStatus, 'In progress'),
    done: countLink(byStatus, 'Done'),
  };
  const counts = {};
  for (const [key, link] of Object.entries(links)) {
    const name = await link.getAttribute('aria-label');
    counts[key] = Number(name.split(': ')[1]);
  }
  return counts;
}

test('change a task status → Overview counts change', async ({ page, request }) => {
  const errors = collectErrors(page);
  // Unique: the `_test` database is shared between runs.
  const stamp = Date.now();
  const projectName = `E2E overview ${stamp}`;
  const title = `E2E overview task ${stamp}`;

  // The data comes from the API: the Projects and Tasks screens have their own journeys.
  const project = await request.post(`${API_BASE_URL}/projects`, { data: { name: projectName } });
  expect(project.status()).toBe(201);
  const { id: projectId } = (await project.json()).data;
  const task = await request.post(`${API_BASE_URL}/tasks`, { data: { title, projectId } });
  expect(task.status()).toBe(201);
  const { id: taskId } = (await task.json()).data;
  const started = await request.patch(`${API_BASE_URL}/tasks/${taskId}/status`, { data: { status: 'in_progress' } });
  expect(started.status()).toBe(200);

  const before = await readCounts(page);
  expect(before.inProgress).toBeGreaterThan(0);
  // The new task and project are the most recently updated ones.
  await expect(page.getByRole('list', { name: 'Recent tasks' }).getByRole('link', { name: title })).toBeVisible();
  await expect(page.getByRole('list', { name: 'Recent projects' }).getByText(projectName)).toBeVisible();

  // Complete it from its project's Tasks tab.
  await page.goto(`/projects/${projectId}/tasks`);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(projectName);
  const status = page.getByLabel(`Status of “${title}”`);
  await status.selectOption({ label: 'Done' });
  await expect(status).toBeEnabled();
  await expect(status).toHaveValue('done');

  const after = await readCounts(page);
  expect(after).toEqual({
    open: before.open - 1,
    completed: before.completed + 1,
    inProgress: before.inProgress - 1,
    done: before.done + 1,
  });
  // Still recent; closed work is never in focus.
  await expect(page.getByRole('list', { name: 'Recent tasks' }).getByRole('link', { name: title })).toBeVisible();
  await expect(page.getByRole('list', { name: 'My Focus' }).getByRole('link', { name: title })).toHaveCount(0);

  // The metric opens the list it counts.
  await countLink(page.getByRole('list', { name: 'Metrics' }), 'Completed tasks').click();
  await expect(page).toHaveURL(/\/tasks\?status=done$/);
  await expect(page.getByLabel('Status', { exact: true })).toHaveValue('done');
  expect(errors).toEqual([]);
});
