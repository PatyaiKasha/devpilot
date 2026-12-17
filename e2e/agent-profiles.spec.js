// S6 journey (ROADMAP S6, MVP plan Epic 7): create a profile from a template →
// duplicate it → disable it, through the real web app and API (see
// playwright.config.js). A profile is a saved configuration: nothing here
// starts or runs an agent.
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

const UUID_PATH = /\/agents\/([0-9a-f-]{36})$/;
const idFromUrl = (page) => new URL(page.url()).pathname.match(UUID_PATH)[1];

test('create a profile from a template → duplicate it → disable it', async ({ page, request }) => {
  const errors = collectErrors(page);
  // Unique: the `_test` database is shared between runs.
  const stamp = Date.now();
  const templateName = `E2E template ${stamp}`;
  const profileName = `E2E reviewer ${stamp}`;
  const copyName = `${profileName} — Copy`;
  const role = `e2e-reviewer-${stamp}`;
  const instructions = 'Review the proposed changes.\n\nPoint out risky edits first.';
  const notifications = page.getByRole('region', { name: 'Notifications' });
  const toast = (title, name) => notifications.getByRole('status').filter({ hasText: name }).getByText(title);
  const state = page.getByRole('definition').filter({ has: page.getByText(/^(Enabled|Disabled)$/) });

  // The template: a profile like a starter profile (the `_test` database is not seeded).
  const created = await request.post(`${API_BASE_URL}/agent-profiles`, {
    data: {
      name: templateName,
      role,
      description: 'Reviews changes before they are merged.',
      instructions,
      capabilities: ['code_review', 'testing'],
    },
  });
  expect(created.status()).toBe(201);
  const templateId = (await created.json()).data.id;

  // Create from the template: the form is filled from it, except the name.
  await page.goto('/agents');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Agents');
  await page.getByRole('link', { name: 'New profile' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('New agent profile');
  await page.getByLabel('Start from').selectOption({ label: templateName });
  await expect(page).toHaveURL(new RegExp(`from=${templateId}`));
  await expect(page.getByLabel('Role')).toHaveValue(role);
  await expect(page.getByLabel('Instructions')).toHaveValue(instructions);
  await expect(page.getByLabel('Capabilities')).toHaveValue('code_review, testing');
  await expect(page.getByLabel('Name')).toHaveValue('');
  await page.getByLabel('Name').fill(profileName);
  await page.getByRole('button', { name: 'Create profile' }).click();
  await expect(page).toHaveURL(UUID_PATH);
  const profileId = idFromUrl(page);
  expect(profileId).not.toBe(templateId);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(profileName);
  await expect(toast('Profile created', profileName)).toBeVisible();
  await expect(state).toHaveText('Enabled');

  // Duplicate it: the copy opens, with a copy name and the same configuration.
  await page.getByRole('button', { name: 'Duplicate' }).click();
  await expect(toast('Profile duplicated', copyName)).toBeVisible();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(copyName);
  const copyId = idFromUrl(page);
  expect(copyId).not.toBe(profileId);
  await expect(page.getByRole('region', { name: 'Instructions' })).toContainText('Point out risky edits first.');
  await expect(state).toHaveText('Enabled');

  // Disable the copy: it stays a saved configuration, now marked disabled, after a reload too.
  await page.getByRole('button', { name: 'Disable' }).click();
  await expect(page.getByRole('button', { name: 'Enable' })).toBeVisible();
  await expect(state).toHaveText('Disabled');
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(copyName);
  await expect(state).toHaveText('Disabled');

  // The list: all three, each with its state; the State filter splits them.
  const table = page.getByRole('table', { name: 'Agent profiles' });
  const row = (name) => table.getByRole('row').filter({ has: page.getByRole('link', { name, exact: true }) });
  await page.goto('/agents');
  await page.getByRole('searchbox', { name: 'Role' }).fill(role);
  await page.getByRole('searchbox', { name: 'Role' }).press('Enter');
  await expect(page).toHaveURL(new RegExp(`role=${role}`));
  await expect(table.getByRole('row')).toHaveCount(4); // header + 3
  await expect(row(copyName).getByText('Disabled', { exact: true })).toBeVisible();
  await expect(row(profileName).getByText('Enabled', { exact: true })).toBeVisible();
  await expect(row(templateName).getByText('Enabled', { exact: true })).toBeVisible();

  await page.getByLabel('State').selectOption({ label: 'Disabled' });
  await expect(page).toHaveURL(/isEnabled=false/);
  await expect(row(copyName)).toBeVisible();
  await expect(table.getByRole('row')).toHaveCount(2); // header + 1

  await page.getByLabel('State').selectOption({ label: 'Enabled' });
  await expect(page).toHaveURL(/isEnabled=true/);
  await expect(row(profileName)).toBeVisible();
  await expect(row(templateName)).toBeVisible();
  await expect(row(copyName)).toHaveCount(0);

  // The API agrees: three records, the copy a disabled twin of the profile.
  const read = async (id) => (await (await request.get(`${API_BASE_URL}/agent-profiles/${id}`)).json()).data;
  const [template, profile, copy] = [await read(templateId), await read(profileId), await read(copyId)];
  const configuration = ({ role: r, description, instructions: text, capabilities, preferredToolId, preferredModelId, projectIds, knowledgeDocumentIds }) => ({
    role: r,
    description,
    instructions: text,
    capabilities,
    preferredToolId,
    preferredModelId,
    projectIds,
    knowledgeDocumentIds,
  });
  expect(profile).toMatchObject({ name: profileName, isEnabled: true, ...configuration(template) });
  expect(copy).toMatchObject({ name: copyName, isEnabled: false, ...configuration(profile) });
  expect(template.isEnabled).toBe(true);
  expect(errors).toEqual([]);
});
