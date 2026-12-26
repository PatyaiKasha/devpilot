// S2 journey (ROADMAP S2, MVP plan Epic 4): create a task in a project and a
// global task → change a status → filter, through the real web app and API
// (see playwright.config.js).
import { expect, test } from '@playwright/test';

import { API_BASE_URL } from './servers.js';
import { collectErrors, createRecord, expectAccessible } from './support.js';

/** Creates a task from the open "New task" panel. */
async function createTask(page, { title, priority }) {
  const panel = page.getByRole('dialog', { name: 'New task' });
  await panel.getByLabel('Title').fill(title);
  await panel.getByLabel('Priority').selectOption({ label: priority });
  await panel.getByRole('button', { name: 'Create task' }).click();
  await expect(panel).toBeHidden();
  await expect(page.getByRole('region', { name: 'Notifications' }).getByText('Task created')).toBeVisible();
}

test('project task + global task → change status → filter', async ({ page, request }) => {
  const errors = collectErrors(page);
  // Unique: the `_test` database is shared between runs.
  const stamp = Date.now();
  const projectName = `E2E tasks ${stamp}`;
  const projectTask = `E2E project task ${stamp}`;
  const globalTask = `E2E global task ${stamp}`;

  // The project comes from the API: the Projects screens have their own journey.
  const created = await request.post(`${API_BASE_URL}/projects`, { data: { name: projectName } });
  expect(created.status()).toBe(201);
  const { id: projectId } = (await created.json()).data;

  // A task in the project, from its Tasks tab: the panel preselects the project.
  await page.goto(`/projects/${projectId}/tasks`);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(projectName);
  await page.getByRole('button', { name: 'New task' }).click();
  await expect(page.getByRole('dialog', { name: 'New task' }).getByLabel('Project')).toHaveValue(projectId);
  await createTask(page, { title: projectTask, priority: 'High' });
  await expect(page.getByRole('button', { name: projectTask, exact: true })).toBeVisible();

  // A global task, from the Tasks page.
  await page.goto('/tasks');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Tasks');
  await page.getByRole('button', { name: 'New task' }).click();
  await expect(page.getByRole('dialog', { name: 'New task' }).getByLabel('Project')).toHaveValue('');
  await createTask(page, { title: globalTask, priority: 'Low' });

  // Both are listed; the Project column tells them apart.
  const search = page.getByRole('searchbox', { name: 'Search tasks' });
  await search.fill(`task ${stamp}`);
  await search.press('Enter');
  const rows = page.getByRole('row');
  const projectRow = rows.filter({ has: page.getByRole('button', { name: projectTask, exact: true }) });
  const globalRow = rows.filter({ has: page.getByRole('button', { name: globalTask, exact: true }) });
  await expect(projectRow.getByRole('link', { name: projectName })).toBeVisible();
  await expect(globalRow.getByText('No project')).toBeVisible();

  // Change the status in place; it survives a reload.
  const status = page.getByLabel(`Status of “${globalTask}”`);
  await status.selectOption({ label: 'In progress' });
  await expect(status).toBeEnabled();
  await expect(status).toHaveValue('in_progress');
  await page.reload();
  await expect(page.getByLabel(`Status of “${globalTask}”`)).toHaveValue('in_progress');

  // Filter: by status, then by project scope; the filters live in the URL.
  await page.getByLabel('Status', { exact: true }).selectOption({ label: 'In progress' });
  await expect(page).toHaveURL(/status=in_progress/);
  await expect(page.getByRole('button', { name: globalTask, exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: projectTask, exact: true })).toHaveCount(0);

  await page.getByLabel('Project', { exact: true }).selectOption(projectId);
  await expect(page.getByRole('heading', { name: 'No tasks match these filters' })).toBeVisible();
  await page.getByLabel('Status', { exact: true }).selectOption({ label: 'Any status' });
  await expect(page.getByRole('button', { name: projectTask, exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: globalTask, exact: true })).toHaveCount(0);

  await page.getByLabel('Project', { exact: true }).selectOption({ label: 'No project' });
  await expect(page).toHaveURL(/projectId=null/);
  await expect(page.getByRole('button', { name: globalTask, exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: projectTask, exact: true })).toHaveCount(0);

  // Clear filters: the search goes too.
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await expect(page).toHaveURL(/\/tasks$/);
  await expect(search).toHaveValue('');
  expect(errors).toEqual([]);
});

test('labels are chips; the suggestions open in view at the end of the panel', async ({ page, request }) => {
  const errors = collectErrors(page);
  const stamp = Date.now();
  const label = `quux ${stamp}`;
  await createRecord(request, 'tasks', { title: `E2E labels source ${stamp}`, labels: [label] });
  const task = await createRecord(request, 'tasks', { title: `E2E labels ${stamp}`, labels: ['backend', 'docs'] });

  // A low window: the field is at its bottom edge.
  await page.setViewportSize({ width: 1280, height: 600 });
  await page.goto(`/tasks?q=${stamp}&taskId=${task.id}`);
  const panel = page.getByRole('dialog', { name: 'Edit task' });
  await panel.getByRole('button', { name: 'Remove docs' }).click();
  await panel.getByLabel('Labels').pressSequentially('quux');
  const option = panel.getByRole('option', { name: label });
  await expect(option).toBeInViewport({ ratio: 1 });
  await expectAccessible(page);

  await option.click();
  await panel.getByRole('button', { name: 'Save changes' }).click();
  await expect(panel).toBeHidden();
  await page.goto(`/tasks?q=${stamp}&taskId=${task.id}`);
  await expect(panel.getByRole('list', { name: 'Added' }).getByRole('listitem')).toHaveText(['backend', label]);
  expect(errors).toEqual([]);
});

test('a task is deleted for good after a confirmation', async ({ page, request }) => {
  const errors = collectErrors(page);
  const stamp = Date.now();
  const title = `E2E delete ${stamp}`;
  const task = await createRecord(request, 'tasks', { title });
  await createRecord(request, 'tasks', { title: `E2E keep ${stamp}` });

  await page.goto(`/tasks?q=${stamp}`);
  const remove = page.getByRole('button', { name: `Delete “${title}”` });
  const dialog = page.getByRole('dialog', { name: `Delete “${title}”?` });
  await remove.click();
  await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused();
  await expectAccessible(page);
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(remove).toBeVisible();

  await remove.click();
  await dialog.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Notifications' }).getByText('Task deleted')).toBeVisible();
  await expect(remove).toHaveCount(0);

  await page.reload();
  await expect(page.getByRole('button', { name: `E2E keep ${stamp}`, exact: true })).toBeVisible();
  await expect(remove).toHaveCount(0);
  expect((await request.get(`${API_BASE_URL}/tasks/${task.id}`)).status()).toBe(404);
  expect(errors).toEqual([]);
});

test('a task is deleted from its panel', async ({ page, request }) => {
  const errors = collectErrors(page);
  const stamp = Date.now();
  const title = `E2E panel delete ${stamp}`;
  const task = await createRecord(request, 'tasks', { title });
  await createRecord(request, 'tasks', { title: `E2E panel keep ${stamp}` });

  await page.goto(`/tasks?q=${stamp}`);
  const open = page.getByRole('button', { name: title, exact: true });
  await open.click();
  const panel = page.getByRole('dialog', { name: 'Edit task' });
  const remove = panel.getByRole('button', { name: 'Delete', exact: true });
  const dialog = page.getByRole('dialog', { name: `Delete “${title}”?` });
  await panel.getByLabel('Title').fill(`${title} edited`);
  await remove.click();
  await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused();
  await expectAccessible(page);
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(remove).toBeFocused();
  await expect(panel.getByLabel('Title')).toHaveValue(`${title} edited`);

  await remove.click();
  await dialog.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Notifications' }).getByText('Task deleted')).toBeVisible();
  await expect(panel).toBeHidden();
  await expect(open).toHaveCount(0);

  await page.reload();
  await expect(page.getByRole('button', { name: `E2E panel keep ${stamp}`, exact: true })).toBeVisible();
  await expect(open).toHaveCount(0);
  expect((await request.get(`${API_BASE_URL}/tasks/${task.id}`)).status()).toBe(404);
  expect(errors).toEqual([]);
});
