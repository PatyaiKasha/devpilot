// Choosing the local folder of a project by browsing (contract §7.9), through
// the real web app, API and file system. PROJECT_ROOTS is the temporary
// folder (playwright.config.js).
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { expect, test } from '@playwright/test';

import { collectErrors, expectAccessible } from './support.js';

let folder;
test.beforeAll(() => {
  // The name sorts first, so a full temporary folder does not cut it off the list.
  folder = realpathSync(mkdtempSync(path.join(tmpdir(), '0-devpilot-e2e-folder-')));
  mkdirSync(path.join(folder, 'group/app'), { recursive: true });
  writeFileSync(path.join(folder, 'group/notes.txt'), 'a file');
  execFileSync('git', ['init', '-q', path.join(folder, 'group/app')]);
});
test.afterAll(() => rmSync(folder, { recursive: true, force: true }));

test('browse to a Git folder with the keyboard, choose it, and save the project', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto('/projects/new');
  await page.getByLabel('Name').fill(`E2E folder ${Date.now()}`);
  await page.getByRole('button', { name: 'Browse…' }).press('Enter');

  const dialog = page.getByRole('dialog', { name: 'Choose a local folder' });
  await dialog.getByRole('button', { name: path.basename(folder), exact: true }).press('Enter');
  await dialog.getByRole('button', { name: 'group' }).press('Enter');
  await expect(dialog.getByRole('listitem')).toHaveText(['app Git']);
  await expect(dialog.getByRole('button', { name: 'Choose this folder' })).toBeDisabled();
  await expectAccessible(page);

  await dialog.getByRole('button', { name: 'app' }).press('Enter');
  // press() does not wait for an enabled button, and it is disabled until the folder is loaded.
  const choose = dialog.getByRole('button', { name: 'Choose this folder' });
  await expect(choose).toBeEnabled();
  await choose.press('Enter');
  await expect(dialog).toBeHidden();
  const chosen = path.join(folder, 'group/app');
  await expect(page.getByLabel('Local folder')).toHaveValue(chosen);

  await page.getByRole('button', { name: 'Create project' }).click();
  await expect(page).toHaveURL(/\/projects\/[0-9a-f-]{36}$/);
  await page.reload();
  await expect(page.getByRole('region', { name: 'Details' })).toContainText(chosen);
  expect(errors).toEqual([]);
});
