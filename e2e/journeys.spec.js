// S8 QA pass (MVP plan §11): the steps of journeys A–D that the slice
// journeys leave out. Journey E is in screen-states.spec.js.
import { expect, test } from '@playwright/test';

import { collectErrors, createRecord, readData } from './support.js';

/** A name no other test or run uses: the `_test` database is shared. */
const unique = (label) => `E2E ${label} ${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const toasts = (page) => page.getByRole('region', { name: 'Notifications' });

test('A: edit a project’s description and tech stack; the change survives a refresh', async ({ page, request }) => {
  const errors = collectErrors(page);
  const project = await createRecord(request, 'projects', {
    name: unique('project'),
    description: 'Before.',
    techStack: ['Next.js'],
  });
  await page.goto(`/projects/${project.id}`);
  await page.getByRole('link', { name: 'Edit project' }).click();
  await expect(page.getByRole('button', { name: 'Save changes' })).toBeDisabled();
  await page.getByLabel('Description').fill('After.');
  await page.getByRole('button', { name: 'Remove Next.js' }).click();
  await page.getByLabel('Tech stack').fill('Fastify, PostgreSQL');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(toasts(page).getByText('Changes saved')).toBeVisible();
  await page.reload();
  await expect(page.getByLabel('Description')).toHaveValue('After.');

  await page.goto(`/projects/${project.id}`);
  await expect(page.getByText('After.')).toBeVisible();
  const details = page.getByRole('region', { name: 'Details' });
  await expect(details.getByText('Fastify')).toBeVisible();
  await expect(details.getByText('Next.js')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('B: change priority, edit and complete a task; the project and global lists agree', async ({ page, request }) => {
  const errors = collectErrors(page);
  const project = await createRecord(request, 'projects', { name: unique('project') });
  const task = await createRecord(request, 'tasks', { title: unique('task'), projectId: project.id });
  const edited = `${task.title} edited`;
  const globalList = `/tasks?q=${encodeURIComponent(task.title)}`;

  await page.goto(`/projects/${project.id}/tasks`);
  const priority = page.getByLabel(`Priority of “${task.title}”`);
  await priority.selectOption({ label: 'High' });
  await expect(priority).toBeEnabled();

  // The detail panel shows the new priority and edits the rest.
  await page.getByRole('button', { name: task.title, exact: true }).click();
  const panel = page.getByRole('dialog', { name: 'Edit task' });
  await expect(panel.getByLabel('Priority')).toHaveValue('high');
  await panel.getByLabel('Title').fill(edited);
  await panel.getByLabel('Description').fill('Details.');
  await panel.getByRole('button', { name: 'Save changes' }).click();
  await expect(panel).toBeHidden();

  // Complete it in the global list; the project's list agrees.
  await page.goto(globalList);
  await expect(page.getByLabel(`Priority of “${edited}”`)).toHaveValue('high');
  const status = page.getByLabel(`Status of “${edited}”`);
  await status.selectOption({ label: 'Done' });
  await expect(status).toBeEnabled();
  await page.goto(`/projects/${project.id}/tasks`);
  await expect(page.getByLabel(`Status of “${edited}”`)).toHaveValue('done');
  await expect(page.getByLabel(`Priority of “${edited}”`)).toHaveValue('high');
  const saved = await readData(request, `/tasks/${task.id}`);
  expect(saved).toMatchObject({ title: edited, description: 'Details.', status: 'done', priority: 'high' });
  expect(saved.completedAt).not.toBeNull();
  expect(errors).toEqual([]);
});

test('C: a profile with a registered tool and model; only the link to the run form leads to a run', async ({ page, request }) => {
  const errors = collectErrors(page);
  const tool = await createRecord(request, 'ai-tools', { name: unique('tool'), category: 'coding_assistant' });
  const provider = await createRecord(request, 'ai-providers', { name: unique('provider') });
  const model = await createRecord(request, 'ai-models', { name: unique('model'), providerId: provider.id });
  const name = unique('Developer');

  await page.goto('/agents/new');
  await page.getByRole('textbox', { name: 'Name', exact: true }).fill(name);
  await page.getByLabel('Role').fill('developer');
  await page.getByLabel('Instructions').fill('Follow the project conventions.');
  await page.getByLabel('Preferred tool').selectOption({ label: tool.name });
  await page.getByLabel('Preferred model').selectOption({ label: `${model.name} · ${provider.name}` });
  await page.getByRole('button', { name: 'Create profile' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(name);

  await page.reload();
  const details = page.getByRole('complementary', { name: 'Details' });
  await expect(details.getByRole('link', { name: tool.name })).toBeVisible();
  await expect(details.getByRole('link', { name: `${model.name} · ${provider.name}` })).toBeVisible();

  // MVP boundary: no control or status suggests that an agent can run.
  const execution = /\b(run|start|launch|execute|stop|running|session|online)\b/i;
  for (const path of [new URL(page.url()).pathname, `/agents?q=${encodeURIComponent(name)}`]) {
    await page.goto(path);
    await expect(page.getByText(name).first()).toBeVisible();
    const main = page.getByRole('main');
    await expect(main.getByRole('button', { name: execution })).toHaveCount(0);
    // An enabled profile links to the form of a new run (D-017); nothing runs from these pages.
    await expect(main.getByRole('link', { name: execution }).and(main.locator(':not([href^="/runs/new?"])'))).toHaveCount(0);
  }
  expect(errors).toEqual([]);
});

test('D: edit a global and a project document; the list finds them by title and by content', async ({ page, request }) => {
  const errors = collectErrors(page);
  const project = await createRecord(request, 'projects', { name: unique('project') });
  const documents = [
    await createRecord(request, 'knowledge', { title: unique('Coding rules'), category: 'coding_rules', content: 'Old.' }),
    await createRecord(request, 'knowledge', {
      title: unique('Architecture'),
      category: 'architecture',
      content: 'Old.',
      projectId: project.id,
    }),
  ];
  const word = `content${Date.now()}`;

  for (const document of documents) {
    await page.goto(`/knowledge/${document.id}`);
    await page.getByRole('button', { name: 'Edit', exact: true }).click();
    await page.getByLabel('Content').fill(`## Edited\n\nAbout ${word}.`);
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(page.getByRole('heading', { name: 'Edited', exact: true })).toBeVisible();
    await page.reload();
    await expect(page.getByRole('article', { name: 'Document content' })).toContainText(`About ${word}.`);
    expect(await readData(request, `/knowledge/${document.id}`)).toMatchObject({
      title: document.title,
      projectId: document.projectId,
      category: document.category,
    });
  }

  const links = page.getByRole('table', { name: 'Knowledge documents' }).getByRole('rowheader').getByRole('link');
  await page.goto(`/knowledge?q=${word}`);
  await expect(links).toHaveCount(2);
  for (const document of documents) {
    await page.goto(`/knowledge?q=${encodeURIComponent(document.title)}`);
    await expect(links).toHaveText([document.title]);
  }
  expect(errors).toEqual([]);
});
