// S8 QA pass (MVP plan §9, §11): the error state of every screen, unknown
// records, failed saves, and what a new user sees: empty states, and the
// Overview filling up (journey E). See playwright.config.js for the servers.
import { expect, test } from '@playwright/test';

import { API_BASE_URL } from './servers.js';
import { collectErrors, createRecord, failRequests, useEmptyWorkspace } from './support.js';

const UNKNOWN_ID = '99999999-9999-4999-8999-999999999999';

test.describe('error states', () => {
  /** Screen → the title of its error and the API path that fails; `{project}` etc. are created records. */
  const SCREENS = [
    ['/', 'Could not load the overview', '/overview'],
    ['/projects', 'Could not load projects', '/projects'],
    ['/projects/{project}', 'Could not load the project', '/projects/{project}'],
    ['/projects/{project}', 'Could not load the tasks', '/tasks'],
    ['/projects/{project}/tasks', 'Could not load tasks', '/tasks'],
    ['/projects/{project}/knowledge', 'Could not load documents', '/knowledge'],
    ['/projects/{project}/settings', 'Could not load the project', '/projects/{project}'],
    ['/tasks', 'Could not load tasks', '/tasks'],
    ['/tools', 'Could not load tools', '/ai-tools'],
    ['/models', 'Could not load models', '/ai-models'],
    ['/models', 'Could not load providers', '/ai-providers'],
    ['/agents', 'Could not load agent profiles', '/agent-profiles'],
    ['/agents/new', 'Could not load tools, models, projects and documents', '/ai-tools'],
    ['/agents/{profile}', 'Could not load the profile', '/agent-profiles/{profile}'],
    ['/runs', 'Could not load runs', '/executions'],
    ['/runs/new', 'Could not load agent profiles', '/agent-profiles'],
    ['/knowledge', 'Could not load documents', '/knowledge'],
    ['/knowledge/{document}', 'Could not load the document', '/knowledge/{document}'],
    ['/search?q=anything', 'Search failed', '/search'],
  ];
  const ids = {};

  test.beforeAll(async ({ request }) => {
    const name = `E2E error states ${Date.now()}`;
    ids.project = (await createRecord(request, 'projects', { name })).id;
    ids.document = (await createRecord(request, 'knowledge', { title: name, category: 'notes', content: 'Text' })).id;
    ids.profile = (await createRecord(request, 'agent-profiles', { name, role: 'qa', instructions: 'Text' })).id;
  });

  for (const [path, title, endpoint] of SCREENS) {
    test(`${path}: “${title}”, then Try again`, async ({ page }) => {
      const fill = (text) => text.replace(/\{(\w+)\}/, (_, key) => ids[key]);
      const failing = (url) => url.href.split('?')[0] === `${API_BASE_URL}${fill(endpoint)}`;
      await failRequests(page, failing);
      await page.goto(fill(path));

      const alert = page.getByRole('alert').filter({ has: page.getByRole('heading', { name: title, exact: true }) });
      await expect(alert).toContainText('The server could not complete the request.');
      await expect(alert).toContainText('req_e2e_simulated');
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

      await page.unroute(failing);
      await alert.getByRole('button', { name: 'Try again' }).click();
      await expect(alert).toBeHidden();
      await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
      await expect(page.getByRole('heading', { name: title, exact: true })).toHaveCount(0);
    });
  }

  for (const [path, title, back] of [
    ['/projects/{id}', 'Project not found', '/projects'],
    ['/projects/{id}/tasks', 'Project not found', '/projects'],
    ['/projects/{id}/knowledge', 'Project not found', '/projects'],
    ['/projects/{id}/settings', 'Project not found', '/projects'],
    ['/knowledge/{id}', 'Document not found', '/knowledge'],
    ['/agents/{id}', 'Profile not found', '/agents'],
    ['/runs/{id}', 'Run not found', '/runs'],
  ]) {
    test(`${path} of an unknown or malformed ID: “${title}”`, async ({ page }) => {
      for (const id of [UNKNOWN_ID, 'not-an-id']) {
        await page.goto(path.replace('{id}', id));
        await expect(page.getByRole('heading', { name: title })).toBeVisible();
        await expect(page.getByRole('button', { name: 'Try again' })).toHaveCount(0);
      }
      await page.getByRole('main').getByRole('link', { name: /^Back to/ }).click();
      await expect(page).toHaveURL(back);
    });
  }

  for (const [path, title] of [
    [`/tasks?taskId=${UNKNOWN_ID}`, 'The task could not be opened'],
    [`/tools?toolId=${UNKNOWN_ID}`, 'The tool could not be opened'],
    [`/models?modelId=${UNKNOWN_ID}`, 'The model could not be opened'],
  ]) {
    test(`a link to an unknown record: “${title}”`, async ({ page }) => {
      await page.goto(path);
      await expect(page.getByRole('region', { name: 'Notifications' }).getByText(title)).toBeVisible();
      await expect(page).toHaveURL(path.split('?')[0]);
    });
  }

  test('a save that never reaches the API keeps what was typed and can be repeated', async ({ page }) => {
    const title = `E2E offline task ${Date.now()}`;
    await page.goto('/tasks');
    await page.getByRole('button', { name: 'New task' }).click();
    const panel = page.getByRole('dialog', { name: 'New task' });
    await panel.getByLabel('Title').fill(title);

    await page.route(`${API_BASE_URL}/tasks`, (route) => route.abort('connectionrefused'));
    await panel.getByRole('button', { name: 'Create task' }).click();
    await expect(panel.getByRole('alert')).toContainText('The task was not saved');
    await expect(panel.getByRole('alert')).toContainText('The DevPilot API could not be reached.');
    await expect(panel.getByLabel('Title')).toHaveValue(title);

    await page.unroute(`${API_BASE_URL}/tasks`);
    await panel.getByRole('button', { name: 'Create task' }).click();
    await expect(panel).toBeHidden();
    await expect(page.getByRole('region', { name: 'Notifications' }).getByText(title)).toBeVisible();
  });
});

// One workspace that starts empty: these run in order, the journey last.
test.describe('a new workspace', () => {
  test.describe.configure({ mode: 'serial' });
  test.beforeEach(({ page }) => useEmptyWorkspace(page));

  for (const [path, title] of [
    ['/', 'Start with your first project'],
    ['/projects', 'No projects yet'],
    ['/projects?status=archived', 'No archived projects'],
    ['/projects?q=nothing', 'No projects match your search'],
    ['/tasks', 'No tasks yet'],
    ['/tasks?status=done', 'No tasks match these filters'],
    ['/tools', 'No tools yet'],
    ['/tools?q=nothing', 'No tools match these filters'],
    ['/models', 'No providers yet'],
    ['/models', 'No models yet'],
    ['/agents', 'No agent profiles yet'],
    ['/agents?q=nothing', 'No profiles match these filters'],
    ['/runs', 'No runs yet'],
    ['/runs?status=failed', 'No runs match these filters'],
    ['/runs/new', 'No active projects'],
    ['/knowledge', 'No documents yet'],
    ['/knowledge?q=nothing', 'No documents match these filters'],
    ['/search', 'Search your workspace'],
    ['/search?q=nothing', 'Nothing matches “nothing”'],
  ]) {
    test(`${path} is empty: “${title}”`, async ({ page }) => {
      const errors = collectErrors(page);
      await page.goto(path);
      await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible();
      expect(errors).toEqual([]);
    });
  }

  test('journey E: the Overview fills up with the first projects and tasks', async ({ page }) => {
    const errors = collectErrors(page);
    const projects = page.getByRole('list', { name: 'Recent projects' }).getByRole('listitem');
    const metric = (label, value) =>
      page.getByRole('list', { name: 'Metrics' }).getByRole('link', { name: `${label}: ${value}`, exact: true });

    await page.goto('/');
    await page.getByRole('link', { name: 'Create a project' }).click();
    for (const name of ['First project', 'Second project']) {
      await page.goto('/projects/new');
      await page.getByLabel('Name').fill(name);
      await page.getByRole('button', { name: 'Create project' }).click();
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(name);
      await expect(page.getByText('No tasks in this project yet.')).toBeVisible();
    }

    // The project's own lists are empty too.
    const sections = page.getByRole('navigation', { name: 'Project sections' });
    await sections.getByRole('link', { name: 'Knowledge' }).click();
    await expect(page.getByRole('heading', { name: 'No documents in this project' })).toBeVisible();
    await sections.getByRole('link', { name: 'Tasks' }).click();
    await expect(page.getByRole('heading', { name: 'No tasks in this project' })).toBeVisible();

    // Projects without tasks: counts are zero, not missing. The last one touched is first.
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Start with your first project' })).toHaveCount(0);
    await expect(metric('Active projects', 2)).toBeVisible();
    await expect(metric('Open tasks', 0)).toBeVisible();
    await expect(page.getByText('No open tasks. Nice work.')).toBeVisible();
    await expect(projects).toHaveText([/^Second project/, /^First project/]);

    // Editing the older project moves it to the top.
    await projects.getByRole('link', { name: 'First project' }).click();
    await page.getByRole('link', { name: 'Edit project' }).click();
    await page.getByLabel('Description').fill('Edited last.');
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(page.getByRole('region', { name: 'Notifications' }).getByText('Changes saved')).toBeVisible();
    await page.goto('/');
    await expect(projects).toHaveText([/^First project/, /^Second project/]);

    // The first task: the empty texts go, the counts follow, the metric opens its list.
    await page.getByRole('link', { name: 'All tasks' }).first().click();
    await page.getByRole('button', { name: 'Create task' }).click();
    const panel = page.getByRole('dialog', { name: 'New task' });
    await panel.getByLabel('Title').fill('First task');
    await panel.getByRole('button', { name: 'Create task' }).click();
    await expect(panel).toBeHidden();
    await page.goto('/');
    await expect(page.getByText('No open tasks. Nice work.')).toHaveCount(0);
    await expect(page.getByRole('list', { name: 'My Focus' }).getByRole('link', { name: 'First task' })).toBeVisible();
    await metric('Open tasks', 1).click();
    await expect(page).toHaveURL(/\/tasks/);
    await expect(page.getByRole('button', { name: 'First task', exact: true })).toBeVisible();
    expect(errors).toEqual([]);
  });
});
