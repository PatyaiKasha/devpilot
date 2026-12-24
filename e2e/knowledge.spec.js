// S5 journey (ROADMAP S5, MVP plan Epic 8): write a global document and a
// project document, and see each in the right lists; a document's Markdown
// never runs code in the page (contract §7.7). Through the real web app and
// API (see playwright.config.js).
import { expect, test } from '@playwright/test';

import { API_BASE_URL } from './servers.js';
import { collectErrors, createRecord } from './support.js';

/** Writes a document in the open editor and returns its ID from the document page URL. */
async function createDocument(page, { title, content, scope }) {
  await page.getByLabel('Title').fill(title);
  if (scope) await expect(page.getByLabel('Scope')).toHaveValue(scope);
  await page.getByLabel('Content').fill(content);
  await page.getByRole('button', { name: 'Create document' }).click();
  await expect(page).toHaveURL(/\/knowledge\/[0-9a-f-]{36}$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(title);
  return new URL(page.url()).pathname.split('/').at(-1);
}

// Markdown that would run code if it were rendered as HTML or as a link target.
const HOSTILE_MARKDOWN = [
  '## Safe heading',
  '',
  '<script>window.__pwned = "script"</script>',
  '',
  '<img src="x" onerror="window.__pwned = \'img\'">',
  '',
  '[a script link](javascript:window.__pwned=1) and [a safe link](https://example.com/docs)',
  '',
  '<iframe src="javascript:window.__pwned=1"></iframe>',
].join('\n');

test('a global and a project document appear in the right lists; Markdown runs no code', async ({ page, request }) => {
  const errors = collectErrors(page);
  page.on('dialog', (dialog) => {
    errors.push(`dialog: ${dialog.message()}`);
    return dialog.dismiss();
  });
  // Unique: the `_test` database is shared between runs.
  const stamp = Date.now();
  const projectName = `E2E knowledge project ${stamp}`;
  const globalTitle = `E2E global doc ${stamp}`;
  const projectTitle = `E2E project doc ${stamp}`;
  const notifications = page.getByRole('region', { name: 'Notifications' });

  const created = await request.post(`${API_BASE_URL}/projects`, { data: { name: projectName } });
  expect(created.status()).toBe(201);
  const projectId = (await created.json()).data.id;

  // A global document from the Knowledge Hub, previewed before it is saved.
  await page.goto('/knowledge');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Knowledge Hub');
  await page.getByRole('link', { name: 'New document' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('New document');
  await page.getByLabel('Content').fill(HOSTILE_MARKDOWN);
  await page.getByRole('button', { name: 'Preview' }).click();
  const preview = page.getByRole('region', { name: 'Rendered preview' });
  await expect(preview.getByRole('heading', { name: 'Safe heading' })).toBeVisible();
  await expect(preview.locator('script, img, iframe, [onerror]')).toHaveCount(0);
  await page.getByRole('button', { name: 'Write' }).click();
  const globalId = await createDocument(page, { title: globalTitle, content: HOSTILE_MARKDOWN, scope: '' });
  await expect(notifications.getByText('Document created')).toBeVisible();

  // The stored source comes back unchanged; the page renders it without running any of it.
  const content = page.getByRole('article', { name: 'Document content' });
  await expect(content.getByRole('heading', { name: 'Safe heading' })).toBeVisible();
  await expect(content.getByRole('link', { name: 'a safe link' })).toHaveAttribute('href', 'https://example.com/docs');
  await expect(content.locator('script, img, iframe, [onerror]')).toHaveCount(0);
  const scriptLink = content.getByText('a script link');
  if ((await scriptLink.getAttribute('href')) !== null) {
    expect(await scriptLink.getAttribute('href')).not.toMatch(/^\s*javascript:/i);
  }
  await scriptLink.click();
  await page.reload();
  await expect(content.getByRole('heading', { name: 'Safe heading' })).toBeVisible();
  expect(await page.evaluate('window.__pwned')).toBeUndefined();
  const stored = await request.get(`${API_BASE_URL}/knowledge/${globalId}`);
  expect((await stored.json()).data).toMatchObject({ scope: 'global', projectId: null, content: HOSTILE_MARKDOWN });

  // A project document from the project's Knowledge tab: the project is preselected.
  await page.goto(`/projects/${projectId}/knowledge`);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(projectName);
  await expect(page.getByText('No documents in this project')).toBeVisible();
  await page.getByRole('link', { name: 'New document' }).first().click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('New document');
  await createDocument(page, { title: projectTitle, content: '# Spec\n\nProject only.', scope: projectId });

  // Hub, every document: both, each with its scope.
  const table = page.getByRole('table', { name: 'Knowledge documents' });
  const row = (title) => table.getByRole('row').filter({ has: page.getByRole('link', { name: title, exact: true }) });
  const search = page.getByRole('searchbox', { name: 'Search documents' });
  await page.goto('/knowledge');
  await search.fill(String(stamp));
  await search.press('Enter');
  await expect(page).toHaveURL(new RegExp(`q=${stamp}`));
  await expect(table.getByRole('row')).toHaveCount(3); // header + 2
  await expect(row(globalTitle).getByRole('cell', { name: 'Global', exact: true })).toBeVisible();
  await expect(row(projectTitle).getByRole('link', { name: projectName, exact: true })).toBeVisible();

  // Hub, global only: the project document is not there.
  await page.getByLabel('Scope').selectOption({ label: 'Global only' });
  await expect(page).toHaveURL(/projectId=null/);
  await expect(row(globalTitle)).toBeVisible();
  await expect(row(projectTitle)).toHaveCount(0);

  // Hub, this project: only its document.
  await page.getByLabel('Scope').selectOption({ label: projectName });
  await expect(page).toHaveURL(new RegExp(`projectId=${projectId}`));
  await expect(row(projectTitle)).toBeVisible();
  await expect(row(globalTitle)).toHaveCount(0);

  // The project's Knowledge tab lists its own document only, after a reload too.
  await page.goto(`/projects/${projectId}/knowledge`);
  await page.reload();
  await expect(row(projectTitle)).toBeVisible();
  await expect(row(globalTitle)).toHaveCount(0);
  await expect(table.getByRole('row')).toHaveCount(2); // header + 1

  // The API agrees.
  const projectList = await request.get(`${API_BASE_URL}/knowledge?projectId=${projectId}`);
  expect((await projectList.json()).data.map((document) => [document.title, document.scope])).toEqual([
    [projectTitle, 'project'],
  ]);
  const globalList = await request.get(`${API_BASE_URL}/knowledge?projectId=null&q=${stamp}`);
  expect((await globalList.json()).data.map((document) => [document.title, document.scope])).toEqual([
    [globalTitle, 'global'],
  ]);
  expect(errors).toEqual([]);
});

test('tags are chips with suggestions from other documents', async ({ page, request }) => {
  const errors = collectErrors(page);
  const stamp = Date.now();
  const tag = `quuz ${stamp}`;
  const source = { category: 'notes', content: 'Text.' };
  await createRecord(request, 'knowledge', { ...source, title: `E2E tags source ${stamp}`, tags: [tag] });
  const document = await createRecord(request, 'knowledge', { ...source, title: `E2E tags ${stamp}`, tags: ['old', 'kept'] });

  await page.goto(`/knowledge/${document.id}`);
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  await page.getByRole('button', { name: 'Remove old' }).click();
  await page.getByLabel('Tags').pressSequentially('quuz');
  await expect(page.getByRole('option', { name: tag })).toBeVisible();
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: 'Save changes' }).click();

  await expect(page.getByRole('button', { name: 'Edit', exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByText(tag, { exact: true })).toBeVisible();
  await expect(page.getByText('kept', { exact: true })).toBeVisible();
  await expect(page.getByText('old', { exact: true })).toHaveCount(0);
  expect(errors).toEqual([]);
});
