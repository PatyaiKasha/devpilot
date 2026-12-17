// S7 journey (ROADMAP S7, MVP plan Epic 9): the global search finds a
// knowledge document and opens it, from the Topbar dialog and from the search
// page; an archived document is never found. Through the real web app and API
// (see playwright.config.js).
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

test('search finds a knowledge document and opens it; archived documents are not found', async ({
  page,
  request,
}) => {
  const errors = collectErrors(page);
  // Unique: the `_test` database is shared between runs. One word, so it is a single search term.
  const stamp = `searche2e${Date.now()}`;
  const title = `E2E search doc ${stamp}`;
  const archivedTitle = `E2E archived doc ${stamp}`;

  const createDocument = async (data) => {
    const response = await request.post(`${API_BASE_URL}/knowledge`, {
      data: { category: 'notes', content: `About ${stamp}.`, ...data },
    });
    expect(response.status()).toBe(201);
    return (await response.json()).data.id;
  };
  const documentId = await createDocument({ title });
  const archivedId = await createDocument({ title: archivedTitle });
  expect((await request.post(`${API_BASE_URL}/knowledge/${archivedId}/archive`)).status()).toBe(200);

  const dialog = page.getByRole('dialog', { name: 'Search' });
  const input = dialog.getByRole('combobox', { name: /^Search projects, tasks/ });
  const results = dialog.getByRole('listbox', { name: 'Search results' });

  // The Topbar dialog, opened with Ctrl+K: Escape closes it.
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await page.keyboard.press('Control+k');
  await expect(dialog).toBeVisible();
  await expect(input).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();

  // Opened from the Topbar button: the document is found under its type, the archived one is not.
  await page.getByRole('button', { name: 'Search' }).click();
  await expect(dialog).toBeVisible();
  await input.fill(stamp);
  await expect(dialog.getByRole('status')).toHaveText('1 result.');
  const knowledgeGroup = results.getByRole('group', { name: 'Knowledge documents' });
  await expect(knowledgeGroup.getByRole('option')).toHaveCount(1);
  await expect(knowledgeGroup.getByRole('option', { name: new RegExp(title) })).toBeVisible();
  await expect(results.getByText(archivedTitle)).toHaveCount(0);

  // The arrow key chooses it and Enter opens the document page.
  await input.press('ArrowDown');
  await expect(knowledgeGroup.getByRole('option')).toHaveAttribute('aria-selected', 'true');
  await input.press('Enter');
  await expect(page).toHaveURL(new RegExp(`/knowledge/${documentId}$`));
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(title);
  await expect(dialog).toBeHidden();

  // `/` opens the dialog again, empty; "See all results" opens the search page.
  await page.keyboard.press('/');
  await expect(dialog).toBeVisible();
  await expect(input).toHaveValue('');
  await input.fill(stamp);
  await dialog.getByRole('link', { name: `See all results for “${stamp}”` }).click();
  await expect(page).toHaveURL(new RegExp(`/search\\?q=${stamp}`));
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Search');
  await expect(page.getByRole('status')).toHaveText(`1 result for “${stamp}”`);
  const section = page.getByRole('region', { name: 'Knowledge documents' });
  await expect(page.getByRole('link', { name: archivedTitle })).toHaveCount(0);

  // From the search page, after a reload, the result link opens the document.
  await page.reload();
  await section.getByRole('link', { name: title, exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/knowledge/${documentId}$`));
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(title);

  // The type filter keeps it; another type does not.
  await page.goto(`/search?q=${stamp}&type=knowledge`);
  await expect(section.getByRole('link', { name: title, exact: true })).toBeVisible();
  await page.goto(`/search?q=${stamp}&type=tasks`);
  await expect(page.getByRole('heading', { name: `Nothing matches “${stamp}”` })).toBeVisible();
  expect(errors).toEqual([]);
});
