// S8 QA pass (ROADMAP S8): the MVP plan §11 edge cases that no slice journey
// covers. Through the real web app and API (see playwright.config.js).
import { expect, test } from '@playwright/test';

import { API_BASE_URL } from './servers.js';
import { collectErrors, createRecord, readData } from './support.js';

/** A name no other test or run uses: the `_test` database is shared. */
const unique = (label) => `E2E ${label} ${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const toasts = (page) => page.getByRole('region', { name: 'Notifications' });

test('blank and too long titles and a bad repository URL are refused before anything is sent', async ({ page }) => {
  const sent = [];
  page.on('request', (request) => {
    if (request.method() === 'POST') sent.push(request.url());
  });

  await page.goto('/projects/new');
  const name = page.getByLabel('Name');
  const url = page.getByLabel('Repository URL');
  const submit = page.getByRole('button', { name: 'Create project' });
  for (const blank of ['', '   ', '\t ']) {
    await name.fill(blank);
    await submit.click();
    await expect(name).toHaveAttribute('aria-invalid', 'true');
  }
  await name.fill('x'.repeat(101));
  await submit.click();
  await expect(name).toHaveAttribute('aria-invalid', 'true');
  await name.fill('A valid name');
  for (const bad of ['not a url', 'javascript:alert(1)', 'ftp://example.com/repo']) {
    await url.fill(bad);
    await submit.click();
    await expect(url, bad).toHaveAttribute('aria-invalid', 'true');
    await expect(name).not.toHaveAttribute('aria-invalid', 'true');
  }

  await page.goto('/tasks');
  await page.getByRole('button', { name: 'New task' }).click();
  const panel = page.getByRole('dialog', { name: 'New task' });
  await panel.getByLabel('Title').fill('   ');
  await panel.getByRole('button', { name: 'Create task' }).click();
  await expect(panel.getByLabel('Title')).toHaveAttribute('aria-invalid', 'true');

  await page.goto('/knowledge/new');
  await page.getByLabel('Title').fill('  ');
  await page.getByLabel('Content').fill(' \n ');
  await page.getByRole('button', { name: 'Create document' }).click();
  await expect(page.getByLabel('Title')).toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByLabel('Content')).toHaveAttribute('aria-invalid', 'true');
  expect(sent).toEqual([]);
});

test('submitting twice creates one record', async ({ page, request }) => {
  const title = unique('double submit');
  // Hold the answer, so the second submit happens while the first is pending.
  let release;
  const held = new Promise((resolve) => {
    release = resolve;
  });
  let posts = 0;
  await page.route(`${API_BASE_URL}/tasks`, async (route) => {
    if (route.request().method() === 'POST') {
      posts += 1;
      await held;
    }
    await route.continue();
  });

  await page.goto('/tasks');
  await page.getByRole('button', { name: 'New task' }).click();
  const panel = page.getByRole('dialog', { name: 'New task' });
  await panel.getByLabel('Title').fill(title);
  await panel.getByRole('button', { name: 'Create task' }).dblclick();
  await expect(panel.getByRole('button', { name: 'Create task' })).toBeDisabled();
  await panel.locator('form').evaluate((form) => form.requestSubmit());
  release();
  await expect(panel).toBeHidden();
  expect(posts).toBe(1);
  expect(await readData(request, `/tasks?q=${encodeURIComponent(title)}`)).toHaveLength(1);
});

test('archiving a project keeps its tasks and documents; no new work can be added to it', async ({ page, request }) => {
  const errors = collectErrors(page);
  const project = await createRecord(request, 'projects', { name: unique('archived project') });
  const task = await createRecord(request, 'tasks', { title: unique('kept task'), projectId: project.id });
  const document = await createRecord(request, 'knowledge', {
    title: unique('kept document'),
    projectId: project.id,
    category: 'architecture',
    content: 'Kept.',
  });

  await page.goto(`/projects/${project.id}/settings`);
  await page.getByRole('button', { name: 'Archive project' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Archive' }).click();
  await expect(toasts(page).getByText('Project archived')).toBeVisible();

  // Both stay, not archived themselves, and stay editable; "New …" is gone.
  await page.goto(`/projects/${project.id}/tasks`);
  await expect(page.getByRole('button', { name: task.title, exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'New task' })).toHaveCount(0);
  const status = page.getByLabel(`Status of “${task.title}”`);
  await status.selectOption({ label: 'Done' });
  await expect(status).toBeEnabled();
  await expect(status).toHaveValue('done');
  await page.goto(`/projects/${project.id}/knowledge`);
  await expect(page.getByRole('link', { name: document.title })).toBeVisible();
  await expect(page.getByRole('link', { name: 'New document' })).toHaveCount(0);
  expect(await readData(request, `/tasks/${task.id}`)).toMatchObject({ archivedAt: null, projectId: project.id });
  expect(await readData(request, `/knowledge/${document.id}`)).toMatchObject({ archivedAt: null, projectId: project.id });

  // An archived project is not offered for new work.
  await page.goto('/tasks');
  await page.getByRole('button', { name: 'New task' }).click();
  const choice = page.getByRole('dialog', { name: 'New task' }).getByLabel('Project');
  await expect(choice.locator('option').first()).toHaveText('No project');
  await expect(choice.locator(`option[value="${project.id}"]`)).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('a profile whose tool, project and document are no longer available stays readable and editable', async ({
  page,
  request,
}) => {
  const errors = collectErrors(page);
  const tool = await createRecord(request, 'ai-tools', { name: unique('tool'), category: 'coding_assistant' });
  const project = await createRecord(request, 'projects', { name: unique('referenced project') });
  const document = await createRecord(request, 'knowledge', { title: unique('doc'), category: 'notes', content: 'Text' });
  const profile = await createRecord(request, 'agent-profiles', {
    name: unique('profile'),
    role: 'qa',
    instructions: 'Text',
    preferredToolId: tool.id,
    projectIds: [project.id],
    knowledgeDocumentIds: [document.id],
  });
  expect((await request.patch(`${API_BASE_URL}/ai-tools/${tool.id}`, { data: { isEnabled: false } })).status()).toBe(200);
  expect((await request.post(`${API_BASE_URL}/projects/${project.id}/archive`)).status()).toBe(200);
  expect((await request.post(`${API_BASE_URL}/knowledge/${document.id}/archive`)).status()).toBe(200);

  await page.goto(`/agents/${profile.id}`);
  await expect(page.getByRole('region', { name: 'Projects' })).toContainText(`${project.name} (archived)`);
  await expect(page.getByRole('region', { name: 'Knowledge documents' })).toContainText('Archived or unavailable document');

  // Editing something else keeps the references (G-08).
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  await expect(page.getByLabel('Preferred tool').locator('option:checked')).toHaveText(`${tool.name} (disabled)`);
  await expect(page.getByLabel(`${project.name} (archived)`)).toBeChecked();
  await page.getByLabel('Role').fill('qa lead');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(toasts(page).getByText('Profile saved')).toBeVisible();
  expect(await readData(request, `/agent-profiles/${profile.id}`)).toMatchObject({
    role: 'qa lead',
    preferredToolId: tool.id,
    projectIds: [project.id],
    knowledgeDocumentIds: [document.id],
  });
  expect(errors).toEqual([]);
});

test('a second tab with old data: archiving again says so and shows the current state', async ({ page, context, request }) => {
  const project = await createRecord(request, 'projects', { name: unique('two tabs') });
  const task = await createRecord(request, 'tasks', { title: unique('stale task') });
  const second = await context.newPage();
  const taskList = `/tasks?q=${encodeURIComponent(task.title)}`;

  // A project archived in one tab.
  for (const tab of [page, second]) {
    await tab.goto(`/projects/${project.id}/settings`);
    await expect(tab.getByLabel('Name')).toHaveValue(project.name);
  }
  await page.getByRole('button', { name: 'Archive project' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Archive' }).click();
  await expect(toasts(page).getByText('Project archived')).toBeVisible();
  await second.getByRole('button', { name: 'Archive project' }).click();
  await second.getByRole('dialog').getByRole('button', { name: 'Archive' }).click();
  await expect(toasts(second).getByText('This item is already archived.')).toBeVisible();
  await expect(second.getByRole('region', { name: 'Archived project' })).toBeVisible();
  await expect(second.getByLabel('Name')).toBeDisabled();

  // A task archived in one tab: a change in the other refreshes the list.
  for (const tab of [page, second]) {
    await tab.goto(taskList);
    await expect(tab.getByRole('button', { name: task.title, exact: true })).toBeVisible();
  }
  await page.getByRole('button', { name: `Archive “${task.title}”` }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Archive' }).click();
  await expect(toasts(page).getByText('Task archived')).toBeVisible();
  await second.getByLabel(`Status of “${task.title}”`).selectOption({ label: 'Done' });
  await expect(toasts(second).getByText('This item is already archived.')).toBeVisible();
  await expect(second.getByRole('button', { name: task.title, exact: true })).toHaveCount(0);
});

test('search shortcuts do not interrupt typing', async ({ page }) => {
  const search = page.getByRole('dialog', { name: 'Search' });

  // `/` is text in every kind of field.
  await page.goto('/projects/new');
  for (const label of ['Name', 'Description', 'Repository URL']) {
    await page.getByLabel(label).focus();
    await page.keyboard.type('a/b');
    await expect(page.getByLabel(label)).toHaveValue('a/b');
  }
  await expect(search).toBeHidden();

  // Ctrl+K works from a field, and what was typed stays.
  await page.keyboard.press('Control+k');
  await expect(search).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(search).toBeHidden();
  await expect(page.getByLabel('Repository URL')).toBeFocused();
  await expect(page.getByLabel('Name')).toHaveValue('a/b');

  // Another open panel keeps the keyboard.
  await page.goto('/tasks');
  await page.getByRole('button', { name: 'New task' }).click();
  const panel = page.getByRole('dialog', { name: 'New task' });
  await panel.getByLabel('Title').focus();
  await page.keyboard.type('fix a/b');
  await page.keyboard.press('Control+k');
  await expect(search).toBeHidden();
  await expect(panel.getByLabel('Title')).toHaveValue('fix a/b');
});
