// S1 journey (ROADMAP S1, MVP plan Epic 3): create a project → reload →
// open it from the list → archive → restore, through the real web app and
// API (see playwright.config.js).
import { expect, test } from '@playwright/test';

/** Fails the test on any uncaught page error or console error. */
function collectErrors(page) {
  const errors = [];
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console: ${message.text()}`);
  });
  return errors;
}

test('create a project → reload → open it → archive → restore', async ({ page }) => {
  const errors = collectErrors(page);
  // Unique: the `_test` database is shared between runs.
  const name = `E2E project ${Date.now()}`;
  const heading = page.getByRole('heading', { level: 1 });
  const notifications = page.getByRole('region', { name: 'Notifications' });

  // Create.
  await page.goto('/projects/new');
  await page.getByLabel('Name').fill(`  ${name}  `);
  await page.getByLabel('Description').fill('Created by the E2E journey.');
  await page.getByLabel('Tech stack').fill('Next.js, PostgreSQL');
  await page.getByRole('button', { name: 'Create project' }).click();

  await expect(page).toHaveURL(/\/projects\/[0-9a-f-]{36}$/);
  const projectUrl = page.url();
  await expect(heading).toHaveText(name);
  await expect(notifications.getByText('Project created')).toBeVisible();

  // Reload: the project comes from the API, not from client state.
  await page.reload();
  await expect(heading).toHaveText(name);
  const details = page.getByRole('region', { name: 'Details' });
  await expect(details.getByText('Next.js')).toBeVisible();
  await expect(details.getByText('PostgreSQL')).toBeVisible();
  await expect(details.getByText('Active')).toBeVisible();

  // Open it from the list.
  await page.goto('/projects');
  await page.getByRole('searchbox', { name: 'Search projects' }).fill(name);
  await page.getByRole('searchbox', { name: 'Search projects' }).press('Enter');
  await page.getByRole('link', { name }).click();
  await expect(page).toHaveURL(projectUrl);
  await expect(heading).toHaveText(name);

  // Archive from the settings page.
  await page.getByRole('link', { name: 'Edit project' }).click();
  await expect(heading).toHaveText('Project settings');
  await page.getByRole('button', { name: 'Archive project' }).click();
  const archiveDialog = page.getByRole('dialog', { name: `Archive “${name}”?` });
  await archiveDialog.getByRole('button', { name: 'Archive' }).click();
  await expect(archiveDialog).toBeHidden();
  await expect(notifications.getByText('Project archived')).toBeVisible();
  await expect(page.getByRole('region', { name: 'Archived project' })).toBeVisible();
  await expect(page.getByLabel('Name')).toBeDisabled();

  // Archived: out of the default list, in the archived one.
  const search = encodeURIComponent(name);
  await page.goto(`/projects?q=${search}`);
  await expect(page.getByRole('heading', { name: 'No projects match your search' })).toBeVisible();
  await page.goto(`/projects?q=${search}&status=archived`);
  await page.getByRole('link', { name }).click();

  // Restore from the overview.
  const notice = page.getByRole('region', { name: 'Archived project' });
  await expect(notice).toBeVisible();
  await expect(page.getByRole('link', { name: 'Edit project' })).toHaveCount(0);
  await notice.getByRole('button', { name: 'Restore project' }).click();
  const restoreDialog = page.getByRole('dialog', { name: `Restore “${name}”?` });
  await restoreDialog.getByRole('button', { name: 'Restore' }).click();
  await expect(restoreDialog).toBeHidden();
  await expect(notifications.getByText('Project restored')).toBeVisible();
  await expect(notice).toBeHidden();
  await expect(page.getByRole('region', { name: 'Details' }).getByText('Active')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Edit project' })).toBeVisible();

  // Restored: back in the default list after a reload.
  await page.goto(`/projects?q=${search}`);
  await expect(page.getByRole('link', { name })).toBeVisible();
  expect(errors).toEqual([]);
});
