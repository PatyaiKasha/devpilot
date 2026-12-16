// S4 journey (ROADMAP S4, MVP plan Epic 6): add a provider → add a model →
// mark it preferred, through the real web app and API (see
// playwright.config.js). Catalog data only: nothing here is a live connection.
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

/** Adds a model from the open "New model" panel. */
async function addModel(page, { provider, name, inputPrice, preferred = false }) {
  const panel = page.getByRole('dialog', { name: 'New model' });
  await panel.getByLabel('Provider').selectOption({ label: provider });
  await panel.getByLabel('Name').fill(name);
  if (inputPrice !== undefined) await panel.getByLabel('Input price').fill(inputPrice);
  if (preferred) await panel.getByLabel('Preferred model').check();
  await panel.getByRole('button', { name: 'Add model' }).click();
  await expect(panel).toBeHidden();
  // The toast names the model: an earlier "Model added" toast may still be shown.
  const toast = page.getByRole('region', { name: 'Notifications' }).getByRole('status').filter({ hasText: name });
  await expect(toast.getByText('Model added')).toBeVisible();
}

test('add a provider → add a model → mark it preferred', async ({ page, request }) => {
  const errors = collectErrors(page);
  // Unique: the `_test` database is shared between runs.
  const stamp = Date.now();
  const providerName = `E2E provider ${stamp}`;
  const firstModel = `E2E model A ${stamp}`;
  const secondModel = `E2E model B ${stamp}`;
  const notifications = page.getByRole('region', { name: 'Notifications' });

  await page.goto('/models');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('AI Models');

  // Add a provider.
  await page.getByRole('button', { name: 'New provider' }).click();
  const providerPanel = page.getByRole('dialog', { name: 'New provider' });
  await providerPanel.getByLabel('Name').fill(providerName);
  await providerPanel.getByLabel('Website').fill('https://example.com');
  await providerPanel.getByRole('button', { name: 'Add provider' }).click();
  await expect(providerPanel).toBeHidden();
  await expect(notifications.getByText('Provider added')).toBeVisible();
  const providers = page.getByRole('table', { name: 'AI providers' });
  await expect(providers.getByRole('button', { name: providerName, exact: true })).toBeVisible();

  // Show only this provider's models: the list is shared with other runs.
  await page.getByLabel('Provider', { exact: true }).selectOption({ label: providerName });
  await expect(page).toHaveURL(/providerId=[0-9a-f-]{36}/);

  // A model that starts as the preferred one, and one with a known input price only.
  await page.getByRole('button', { name: 'New model' }).click();
  await addModel(page, { provider: providerName, name: firstModel, preferred: true });
  await page.getByRole('button', { name: 'New model' }).click();
  await addModel(page, { provider: providerName, name: secondModel, inputPrice: '2.5' });

  // Grouped under the provider; a missing price reads "unknown", never 0.
  const group = page.getByRole('region', { name: providerName });
  const row = (name) => group.getByRole('row').filter({ has: page.getByRole('button', { name, exact: true }) });
  await expect(row(secondModel).getByRole('cell', { name: '$2.50' })).toBeVisible();
  await expect(row(secondModel).getByText('unknown')).toHaveCount(2); // context window, output price
  await expect(row(firstModel).getByText('unknown')).toHaveCount(3);
  await expect(row(firstModel).getByText('Preferred', { exact: true })).toBeVisible();

  // Mark the second model preferred: the first one is cleared (contract §7.5).
  await group.getByRole('button', { name: `Make “${secondModel}” preferred` }).click();
  await expect(notifications.getByText('Preferred model set')).toBeVisible();
  await expect(group.getByRole('button', { name: `Clear preferred: “${secondModel}”` })).toBeVisible();
  await expect(group.getByRole('button', { name: `Make “${firstModel}” preferred` })).toBeVisible();
  await expect(row(firstModel).getByText('Preferred', { exact: true })).toHaveCount(0);

  // It survives a reload, and the API agrees: exactly one preferred model.
  await page.reload();
  await expect(row(secondModel).getByText('Preferred', { exact: true })).toBeVisible();
  const response = await request.get(`${API_BASE_URL}/ai-models?isPreferred=true`);
  expect(response.status()).toBe(200);
  expect((await response.json()).data.map((model) => model.name)).toEqual([secondModel]);
  expect(errors).toEqual([]);
});
