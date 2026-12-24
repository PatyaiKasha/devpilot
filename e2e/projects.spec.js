// S1 journey (ROADMAP S1, MVP plan Epic 3): create a project → reload →
// open it from the list → archive → restore, through the real web app and
// API (see playwright.config.js).
import { expect, test } from '@playwright/test';

import { collectErrors, createRecord, expectAccessible } from './support.js';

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

test('the Tech stack field: suggestions and chips, from the keyboard and with the mouse', async ({ page, request }) => {
  const errors = collectErrors(page);
  const stamp = Date.now();
  const ownName = `Quuxlang ${stamp}`;
  await createRecord(request, 'projects', { name: `E2E tech stack ${stamp}`, techStack: [ownName] });

  await page.goto('/projects/new');
  await page.getByLabel('Name').fill(`E2E suggestions ${stamp}`);
  const field = page.getByRole('combobox', { name: 'Tech stack' });

  // The name another project uses, with the keyboard.
  await field.pressSequentially('quuxlang');
  await expect(page.getByRole('option', { name: ownName })).toBeVisible();
  await field.pressSequentially(` ${stamp}`);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: `Remove ${ownName}` })).toBeVisible();
  await expect(field).toHaveValue('');

  // A built-in name, with the mouse; the open list is accessible and above the next field.
  await field.pressSequentially('javas');
  const option = page.getByRole('option', { name: 'JavaScript', exact: true });
  await expect(option).toBeVisible();
  await expectAccessible(page);
  await option.click();
  const chips = page.getByRole('list', { name: 'Added' }).getByRole('listitem');
  await expect(chips).toHaveText([ownName, 'JavaScript']);
  await expect(field).toBeFocused();

  // Remove one with its button and one with Backspace; a long name fits at every width.
  const longName = 'unbroken'.repeat(6);
  await field.pressSequentially(`Zod,Vite,${longName},`);
  await page.getByRole('button', { name: 'Remove Zod' }).click();
  await expect(chips).toHaveText([ownName, 'JavaScript', 'Vite', longName]);
  await expectAccessible(page);
  await page.keyboard.press('Backspace');
  await page.keyboard.press('Backspace');
  await expect(chips).toHaveText([ownName, 'JavaScript']);

  // With the input empty, Enter submits the form.
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/projects\/[0-9a-f-]{36}$/);
  const details = page.getByRole('region', { name: 'Details' });
  await expect(details.getByText(ownName)).toBeVisible();
  await expect(details.getByText('JavaScript')).toBeVisible();
  expect(errors).toEqual([]);
});

test('a click on Create works while the Tech stack field still has text', async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 1200 });
  await page.goto('/projects/new');
  await page.getByLabel('Name').fill(`E2E tech stack text ${Date.now()}`);
  const field = page.getByLabel('Tech stack');
  // The text fits in the line, but its chip and an empty input do not: they start a new one and move the button.
  await field.pressSequentially('One technology,Another technology,');
  await field.pressSequentially('A long name of a third one');
  const button = page.getByRole('button', { name: 'Create project' });
  const box = await button.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + 2);
  await page.mouse.down();
  // Less than a pixel: a pressed button itself moves by half of one.
  expect(Math.abs((await button.boundingBox()).y - box.y)).toBeLessThan(1);
  await page.mouse.up();
  await expect(page).toHaveURL(/\/projects\/[0-9a-f-]{36}$/);
  await expect(page.getByRole('region', { name: 'Details' }).getByText('A long name of a third one')).toBeVisible();
});
