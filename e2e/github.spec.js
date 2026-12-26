// The GitHub panel of a project (ADR-006). The answer of the API is replaced
// in the browser: no test asks GitHub.
import { expect, test } from '@playwright/test';

import { API_BASE_URL, WEB_ORIGIN } from './servers.js';
import { collectErrors, createRecord, expectAccessible, failRequests } from './support.js';

const URL_ROOT = 'https://github.com/example/e2e-app';
const updatedAt = '2026-12-24T09:00:00Z';
const SHA = '0123456789abcdef0123456789abcdef01234567';
const LONG = `A long title ${'unbroken'.repeat(30)}`;
const DATA = {
  repository: { fullName: 'example/e2e-app', url: URL_ROOT, isPrivate: true },
  pullRequests: { items: [{ number: 7, title: LONG, url: `${URL_ROOT}/pull/7`, author: 'octocat', updatedAt, isDraft: true }], hasMore: true },
  issues: null,
  commits: { items: [{ sha: SHA, title: 'feat: panel', url: `${URL_ROOT}/commit/${SHA}`, author: 'octocat', committedAt: updatedAt }], hasMore: false },
  fetchedAt: '2026-12-24T10:05:00.000Z',
};

/** A project with a GitHub address, and the address its panel is loaded from. */
async function createProject(request) {
  const project = await createRecord(request, 'projects', { name: `E2E GitHub ${Date.now()}`, repositoryUrl: URL_ROOT });
  return { project, endpoint: `${API_BASE_URL}/projects/${project.id}/github` };
}

const answerWithData = (page, endpoint) =>
  page.route(endpoint, (route) => route.fulfill({ json: { data: DATA }, headers: { 'access-control-allow-origin': WEB_ORIGIN } }));

test('a project shows its pull requests and commits from GitHub', async ({ page, request }) => {
  const { project, endpoint } = await createProject(request);
  await answerWithData(page, endpoint);
  const errors = collectErrors(page);

  await page.goto(`/projects/${project.id}`);
  const panel = page.getByRole('region', { name: 'GitHub' });
  await expect(panel.getByRole('link', { name: /^#7 A long title/ })).toHaveAttribute('href', `${URL_ROOT}/pull/7`);
  await expect(panel.getByRole('link', { name: '0123456 feat: panel' })).toBeVisible();
  await expect(panel.getByText('Not available')).toBeVisible();
  await expectAccessible(page);
  expect(errors).toEqual([]);
});

test('a failure of GitHub stays inside the panel, and Try again loads the data', async ({ page, request }) => {
  const { project, endpoint } = await createProject(request);
  await failRequests(page, endpoint, { status: 503, code: 'GITHUB_RATE_LIMITED' });

  await page.goto(`/projects/${project.id}`);
  const panel = page.getByRole('region', { name: 'GitHub' });
  await expect(panel.getByRole('alert')).toContainText('The request limit of GitHub is reached.');
  await expect(page.getByRole('heading', { level: 1, name: project.name })).toBeVisible();
  await expectAccessible(page);

  await page.unroute(endpoint);
  await answerWithData(page, endpoint);
  await panel.getByRole('button', { name: 'Try again' }).click();
  await expect(panel.getByRole('link', { name: '0123456 feat: panel' })).toBeVisible();
});
