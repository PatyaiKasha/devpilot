// Unsaved form input is never dropped silently (issue #152): panels, links,
// Back and Forward ask first, a reload shows the browser's warning.
import { expect, test } from '@playwright/test';

import { collectErrors, createRecord } from './support.js';

const TEXT = 'Typed but not saved';
const question = (page) => page.getByRole('dialog', { name: 'Discard changes?' });
const keep = (page) => question(page).getByRole('button', { name: 'Keep editing' }).click();
const discard = (page) => question(page).getByRole('button', { name: 'Discard changes' }).click();
const follow = (page, name) =>
  page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name, exact: true }).click();

test('a task panel asks however it is closed', async ({ page }) => {
  const errors = collectErrors(page);
  const panel = page.getByRole('dialog', { name: 'New task' });
  const title = panel.getByLabel('Title');
  const opener = page.getByRole('button', { name: 'New task' }).first();
  await page.goto('/tasks');

  // Nothing typed: no question.
  await opener.click();
  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();

  await opener.click();
  await title.fill(TEXT);
  const ways = {
    Escape: () => page.keyboard.press('Escape'),
    backdrop: () => page.mouse.click(300, 400),
    Close: () => panel.getByRole('button', { name: 'Close' }).click(),
    Cancel: () => panel.getByRole('button', { name: 'Cancel' }).click(),
  };
  for (const [name, close] of Object.entries(ways)) {
    await test.step(name, async () => {
      await close();
      await expect(question(page)).toBeVisible();
      await keep(page);
      await expect(question(page)).toBeHidden();
      await expect(title).toHaveValue(TEXT);
    });
  }

  // Escape again and again: asks, keeps editing, asks… Chrome would close the dialogs by itself.
  for (let press = 0; press < 3; press += 1) {
    await page.keyboard.press('Escape');
    await expect(question(page)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(question(page)).toBeHidden();
  }
  await expect(panel).toBeVisible();
  await expect(title).toHaveValue(TEXT);

  await page.keyboard.press('Escape');
  await discard(page);
  await expect(panel).toBeHidden();
  await expect(opener).toBeFocused();
  await opener.click();
  await expect(title).toHaveValue('');
  expect(errors).toEqual([]);
});

for (const [path, button] of [
  ['/tools', 'New tool'],
  ['/models', 'New provider'],
  ['/models', 'New model'],
]) {
  test(`the “${button}” panel asks before closing`, async ({ page, request }) => {
    await createRecord(request, 'ai-providers', { name: `E2E unsaved catalog ${path} ${Date.now()}` });
    await page.goto(path);
    await page.getByRole('button', { name: button }).first().click();
    const panel = page.getByRole('dialog', { name: button });
    const name = panel.getByRole('textbox', { name: 'Name' });
    await name.fill(TEXT);
    await page.keyboard.press('Escape');
    await keep(page);
    await expect(name).toHaveValue(TEXT);
    await panel.getByRole('button', { name: 'Cancel' }).click();
    await discard(page);
    await expect(panel).toBeHidden();
  });
}

const create = (request, collection, data) => createRecord(request, collection, { ...data, [collection === 'knowledge' ? 'title' : 'name']: `E2E unsaved ${Date.now()}` });
const edit = (page) => page.getByRole('button', { name: 'Edit', exact: true }).click();

/** Each form page: its name, the field to type in, how to get its path, and how to start editing. */
const FORM_PAGES = [
  ['new project', 'Description', () => '/projects/new'],
  ['project settings', 'Description', async (request) => `/projects/${(await create(request, 'projects', {})).id}/settings`],
  ['new document', 'Content', () => '/knowledge/new'],
  ['document', 'Content', async (request) => `/knowledge/${(await create(request, 'knowledge', { category: 'notes', content: 'Saved.' })).id}`, edit],
  ['new profile', 'Instructions', () => '/agents/new'],
  ['profile', 'Instructions', async (request) => `/agents/${(await create(request, 'agent-profiles', { role: 'e2e', instructions: 'Saved.' })).id}`, edit],
];

for (const [name, label, getPath, open] of FORM_PAGES) {
  test(`${name}: links, Back, Forward and reload ask`, async ({ page, request }) => {
    const errors = collectErrors(page);
    const path = await getPath(request);
    const field = page.getByRole('textbox', { name: label });
    const here = new RegExp(`${path}$`);
    // Tools → Tasks → the form, so that Back has somewhere to go.
    await page.goto('/tools');
    await follow(page, 'Tasks');
    await expect(page).toHaveURL(/\/tasks$/);
    await page.evaluate((to) => globalThis.next.router.push(to), path);
    await expect(page).toHaveURL(here);
    await open?.(page);
    await field.fill(TEXT);

    await follow(page, 'AI Tools');
    await keep(page);
    await expect(page).toHaveURL(here);
    await expect(field).toHaveValue(TEXT);

    await page.evaluate(() => globalThis.history.back());
    await keep(page);
    await expect(page).toHaveURL(here);
    await expect(field).toHaveValue(TEXT);

    // Two entries at once: the move is repeated as it was.
    await page.evaluate(() => globalThis.history.go(-2));
    await expect(question(page)).toBeVisible();
    await expect(page).toHaveURL(here);
    await discard(page);
    await expect(page).toHaveURL(/\/tools$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('AI Tools');

    // Forward again, to a form without changes.
    await page.evaluate(() => globalThis.history.go(2));
    await expect(page).toHaveURL(here);
    await open?.(page);
    await expect(field).not.toHaveValue(TEXT);

    await field.fill(TEXT);
    const warnings = [];
    page.once('dialog', (dialog) => {
      warnings.push(dialog.type());
      return dialog.accept();
    });
    await page.reload();
    expect(warnings).toEqual(['beforeunload']);
    expect(errors).toEqual([]);
  });
}

test('Cancel while editing asks; a saved form does not', async ({ page, request }) => {
  const errors = collectErrors(page);
  const document = await createRecord(request, 'knowledge', { title: `E2E unsaved edit ${Date.now()}`, category: 'notes', content: 'Saved.' });
  await page.goto(`/knowledge/${document.id}`);
  const content = page.getByRole('textbox', { name: 'Content' });
  const edit = page.getByRole('button', { name: 'Edit', exact: true });
  await edit.click();
  await content.fill(TEXT);
  await page.getByRole('button', { name: 'Cancel' }).click();
  await keep(page);
  await expect(content).toHaveValue(TEXT);
  await page.getByRole('button', { name: 'Cancel' }).click();
  await discard(page);
  await expect(edit).toBeFocused();

  await edit.click();
  await content.fill(TEXT);
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(edit).toBeVisible();
  await follow(page, 'Tasks');
  await expect(page).toHaveURL(/\/tasks$/);

  // A create page moves on to the new record without a question.
  await page.goto('/projects/new');
  await page.getByLabel('Name').fill(`E2E unsaved create ${Date.now()}`);
  await page.getByRole('button', { name: 'Create project' }).click();
  await expect(page).toHaveURL(/\/projects\/[0-9a-f-]{36}$/);
  await expect(question(page)).toBeHidden();
  expect(errors).toEqual([]);
});

test('another starting profile asks before it replaces the input', async ({ page, request }) => {
  const template = await createRecord(request, 'agent-profiles', { name: `E2E unsaved template ${Date.now()}`, role: 'e2e', instructions: 'From the template.' });
  await page.goto('/agents/new');
  const instructions = page.getByRole('textbox', { name: 'Instructions' });
  const from = page.getByLabel('Start from');
  const entries = await page.evaluate(() => globalThis.history.length);
  await instructions.fill(TEXT);
  await from.selectOption(template.id);
  await keep(page);
  await expect(instructions).toHaveValue(TEXT);
  await expect(from).toHaveValue('');
  await from.selectOption(template.id);
  await discard(page);
  await expect(instructions).toHaveValue('From the template.');
  // Replaced, not pushed: Back still leaves the page.
  expect(await page.evaluate(() => globalThis.history.length)).toBe(entries);
});
