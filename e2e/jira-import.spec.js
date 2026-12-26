// Import of a task from Jira (ADR-007). The answer of the import request is
// replaced in the browser, so no test asks Jira; the task is saved for real.
import { expect, test } from '@playwright/test';

import { API_BASE_URL, WEB_ORIGIN } from './servers.js';
import { collectErrors, createRecord, expectAccessible, failRequests, readData } from './support.js';

const IMPORT_URL = `${API_BASE_URL}/tasks/jira-import?*`;

test('import from Jira → edit → save; a second import warns', async ({ page, request }) => {
  const errors = collectErrors(page);
  const stamp = Date.now();
  const key = `E2E-${stamp}`;
  const jiraUrl = `https://example.atlassian.net/browse/${key}`;
  const data = {
    task: { title: `Jira ${stamp}`, description: '## Goal\n\n- one', priority: 'high', dueDate: '2026-12-31', labels: ['backend'], jiraUrl },
    notes: [{ code: 'description_incomplete', details: ['image or attachment', 'unbroken'.repeat(12)] }],
    existingTask: null,
  };
  await page.route(IMPORT_URL, (route) => route.fulfill({ json: { data }, headers: { 'access-control-allow-origin': WEB_ORIGIN } }));

  await page.goto('/tasks');
  await page.getByRole('button', { name: 'Import from Jira' }).click();
  const dialog = page.getByRole('dialog', { name: 'Import from Jira' });
  await expect(dialog.getByLabel('Issue key or link')).toBeFocused();
  await expectAccessible(page);
  await page.keyboard.type(jiraUrl);
  await page.keyboard.press('Enter');

  const panel = page.getByRole('dialog', { name: 'New task' });
  await expect(panel.getByLabel('Title')).toHaveValue(`Jira ${stamp}`);
  await expect(panel.getByText(/Not taken from the description: image or attachment/)).toBeVisible();
  await expectAccessible(page);
  await panel.getByLabel('Title').fill(`Jira edited ${stamp}`);
  await panel.getByRole('button', { name: 'Create task' }).click();
  await expect(panel).toBeHidden();

  const [task] = await readData(request, `/tasks?q=Jira%20edited%20${stamp}`);
  expect(task).toMatchObject({ jiraUrl, description: data.task.description, priority: 'high', dueDate: '2026-12-31', labels: ['backend'] });

  data.existingTask = { id: task.id, title: task.title };
  await page.getByRole('button', { name: 'Import from Jira' }).click();
  await page.keyboard.type(key);
  await page.keyboard.press('Enter');
  await expect(panel.getByText('Already imported:')).toBeVisible();
  await expectAccessible(page);
  await panel.getByRole('link', { name: task.title }).click();
  const edit = page.getByRole('dialog', { name: 'Edit task' });
  await expect(edit.getByRole('link', { name: key })).toHaveAttribute('href', jiraUrl);
  await expect(edit.getByLabel('Title')).toHaveValue(task.title);
  expect(errors).toEqual([]);
});

test('an issue that Jira does not have marks the field, and the keyboard stays there', async ({ page }) => {
  await failRequests(page, IMPORT_URL, { status: 404, code: 'JIRA_ISSUE_NOT_FOUND' });
  await page.goto('/tasks');
  await page.getByRole('button', { name: 'Import from Jira' }).click();
  await page.keyboard.type('ABC-404');
  await page.keyboard.press('Enter');
  const field = page.getByRole('dialog', { name: 'Import from Jira' }).getByLabel('Issue key or link');
  await expect(field).toHaveAttribute('aria-invalid', 'true');
  await expect(field).toBeFocused();
  await expectAccessible(page);
});

test('without the settings the dialog names them, and tasks keep working', async ({ page, request }) => {
  const task = await createRecord(request, 'tasks', { title: `Jira none ${Date.now()}` });
  await page.goto(`/tasks?q=${encodeURIComponent(task.title)}`);
  await page.getByRole('button', { name: 'Import from Jira' }).click();
  await page.keyboard.type('ABC-1');
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog', { name: 'Import from Jira' });
  await expect(dialog.getByRole('listitem')).toHaveText([
    'DEVPILOT_JIRA_SITE',
    'DEVPILOT_JIRA_CLOUD_ID',
    'DEVPILOT_JIRA_EMAIL',
    'DEVPILOT_JIRA_TOKEN',
  ]);
  await expect(dialog.getByLabel('Issue key or link')).toBeFocused();
  await expectAccessible(page);
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('button', { name: task.title, exact: true })).toBeVisible();
});
