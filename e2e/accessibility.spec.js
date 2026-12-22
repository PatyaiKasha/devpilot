// S8 QA pass (ROADMAP S8, MVP plan §10–§11): automated accessibility rules,
// narrower desktop widths with very long names, and keyboard and focus
// behavior. Through the real web app and API (see playwright.config.js).
import { AxeBuilder } from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

import { API_BASE_URL } from './servers.js';
import { createRecord, failRequests } from './support.js';

/* global document, getComputedStyle -- used in functions that run in the page */

const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
// Experimental in axe-core: it wants "Open tasks: 3" to repeat the visible text in its visual order ("3 Open tasks").
const DISABLED_RULES = ['label-content-name-mismatch'];
/** Desktop widths narrower than Playwright's default 1280: a small laptop and half a wide screen. */
const WIDTHS = [1024, 800];

// Unique: the `_test` database is shared between runs.
const stamp = Date.now();
/** A valid name as long as the contract allows, with one part that has no place to wrap. */
const longName = (label, length = 100) => `${label} ${stamp} ${'unbroken'.repeat(30)}`.slice(0, length);

/** Every screen with content: its path and a text that shows its data has loaded. */
let screens;

test.beforeAll(async ({ request }) => {
  const project = await createRecord(request, 'projects', {
    name: longName('QA project'),
    description: longName('Description', 400),
    techStack: ['Next.js', 'PostgreSQL', 'Fastify', 'Zod'],
    repositoryUrl: `https://example.com/${'long-path-'.repeat(15)}`,
    instructions: longName('Instructions', 400),
  });
  const task = await createRecord(request, 'tasks', {
    title: longName('QA task', 200),
    description: longName('Description', 400),
    projectId: project.id,
    priority: 'high',
    dueDate: '2020-01-01',
    labels: ['backend', 'docs', 'qa', 'release'],
  });
  const tool = await createRecord(request, 'ai-tools', { name: longName('QA tool'), category: 'coding_assistant' });
  const provider = await createRecord(request, 'ai-providers', { name: longName('QA provider') });
  const model = await createRecord(request, 'ai-models', { name: longName('QA model'), providerId: provider.id });
  const document = await createRecord(request, 'knowledge', {
    title: longName('QA document', 200),
    projectId: project.id,
    category: 'notes',
    tags: ['frontend', 'standards'],
    content: [
      '## Heading',
      `A paragraph with a [link](https://example.com) and ${'unbroken'.repeat(30)}.`,
      `\`\`\`js\nconst line = '${'long '.repeat(60)}';\n\`\`\``,
      `| Column | ${'wide'.repeat(40)} |\n| --- | --- |\n| a | b |`,
      '- item',
    ].join('\n\n'),
  });
  const profile = await createRecord(request, 'agent-profiles', {
    name: longName('QA profile'),
    role: longName('role', 80),
    instructions: longName('Instructions', 400),
    capabilities: ['code_review', 'testing'],
    preferredToolId: tool.id,
    preferredModelId: model.id,
    projectIds: [project.id],
    knowledgeDocumentIds: [document.id],
  });

  const q = encodeURIComponent(String(stamp));
  screens = {
    overview: ['/', 'Recent projects'],
    projects: [`/projects?q=${q}`, project.name],
    'new project': ['/projects/new', 'Create project'],
    project: [`/projects/${project.id}`, task.title],
    'project tasks': [`/projects/${project.id}/tasks`, task.title],
    'project knowledge': [`/projects/${project.id}/knowledge`, document.title],
    'project settings': [`/projects/${project.id}/settings`, 'Save changes'],
    tasks: [`/tasks?q=${q}`, task.title],
    'task panel': [`/tasks?q=${q}&taskId=${task.id}`, 'Edit task'],
    agents: [`/agents?q=${q}`, profile.name],
    'new profile': ['/agents/new', 'Create profile'],
    'agent profile': [`/agents/${profile.id}`, document.title],
    models: [`/models?providerId=${provider.id}`, model.name],
    'model panel': [`/models?modelId=${model.id}`, 'Edit model'],
    tools: [`/tools?q=${q}`, tool.name],
    'tool panel': [`/tools?toolId=${tool.id}`, 'Edit tool'],
    knowledge: [`/knowledge?q=${q}`, document.title],
    'new document': ['/knowledge/new', 'Create document'],
    document: [`/knowledge/${document.id}`, 'Heading'],
    search: [`/search?q=${q}`, document.title],
    'not found': ['/does-not-exist', 'This page does not exist'],
  };
});

const SCREEN_NAMES = [
  'overview', 'projects', 'new project', 'project', 'project tasks', 'project knowledge', 'project settings',
  'tasks', 'task panel', 'agents', 'new profile', 'agent profile', 'models', 'model panel', 'tools', 'tool panel',
  'knowledge', 'new document', 'document', 'search', 'not found',
];

async function openScreen(page, name) {
  const [path, loadedText] = screens[name];
  await page.goto(path);
  await expect(page.getByText(loadedText, { exact: true }).filter({ visible: true }).first()).toBeVisible();
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
}

/** What sticks out of the page to the right: the page's own sideways scroll, and the elements that cause it. */
function measureOverflow() {
  const limit = document.documentElement.clientWidth;
  // Wide tables and code scroll inside their own box.
  const insideOwnBox = (element) => {
    for (let box = element.parentElement; box && box !== document.body; box = box.parentElement) {
      if (getComputedStyle(box).overflowX !== 'visible') return true;
    }
    return false;
  };
  return {
    pageScroll: document.documentElement.scrollWidth - limit,
    elements: [...document.body.querySelectorAll('*')]
      .filter((element) => element.getBoundingClientRect().right > limit + 1 && !insideOwnBox(element))
      .map((element) => element.outerHTML.slice(0, 120)),
  };
}

for (const name of SCREEN_NAMES) {
  test(`accessibility rules and narrow widths: ${name}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
    await openScreen(page, name);

    for (const theme of ['light', 'dark']) {
      await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
      const { violations } = await new AxeBuilder({ page }).withTags(WCAG_TAGS).disableRules(DISABLED_RULES).analyze();
      const found = violations.flatMap(({ id, nodes }) => nodes.map((node) => `${id}: ${node.html} ${node.failureSummary}`));
      expect.soft(found, `${theme} theme`).toEqual([]);
    }

    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 720 });
      expect.soft(await page.evaluate(measureOverflow), `at ${width}px`).toEqual({ pageScroll: 0, elements: [] });
    }
  });
}

test('the skip link is the first stop and moves past the navigation', async ({ page }) => {
  await openScreen(page, 'projects');
  await page.keyboard.press('Tab');
  const skipLink = page.getByRole('link', { name: 'Skip to content' });
  await expect(skipLink).toBeFocused();
  await expect(skipLink).toBeInViewport();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('main')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('main').getByRole('link', { name: 'New project' })).toBeFocused();
});

test('keyboard only: every stop on a list screen has a visible focus ring', async ({ page }) => {
  await openScreen(page, 'tasks');
  const seen = [];
  for (let step = 0; step < 60; step += 1) {
    await page.keyboard.press('Tab');
    const stop = await page.evaluate(() => {
      const element = document.activeElement;
      if (element === document.body) return null;
      // A hidden radio (the theme switcher) shows its focus on its label.
      const ring = [element, element.closest('label')].some((candidate) => {
        if (!candidate) return false;
        const style = getComputedStyle(candidate);
        return style.outlineStyle !== 'none' && Number.parseFloat(style.outlineWidth) >= 2;
      });
      // The last stop inside a date field is the browser's own calendar button, with the browser's own ring.
      if (element.matches('input[type="date"]:not(:focus-visible)')) return { ring: true, html: 'calendar button' };
      return { ring, html: element.outerHTML.slice(0, 100) };
    });
    if (stop === null) break;
    seen.push(stop);
  }
  expect(seen.length).toBeGreaterThan(15);
  expect(seen.filter(({ ring }) => !ring)).toEqual([]);
});

test('keyboard only: create a task in the panel; the focus stays inside it, then returns', async ({ page }) => {
  await page.goto('/tasks');
  const newTask = page.getByRole('button', { name: 'New task' });
  const panel = page.getByRole('dialog', { name: 'New task' });
  const title = `E2E keyboard task ${Date.now()}`;

  await newTask.focus();
  await page.keyboard.press('Enter');
  await expect(panel.getByLabel('Title')).toBeFocused();

  // Tab goes around the panel and never reaches the page behind it.
  for (let step = 0; step < 12; step += 1) {
    await page.keyboard.press('Tab');
    const behind = await page.evaluate(
      () => document.activeElement !== document.body && document.activeElement.closest('dialog') === null,
    );
    expect(behind, `after ${step + 1} tabs`).toBe(false);
  }

  // Escape closes it and gives the focus back to the button that opened it.
  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();
  await expect(newTask).toBeFocused();

  // Enter in the title field submits the form.
  await page.keyboard.press('Enter');
  await expect(panel.getByLabel('Title')).toBeFocused();
  await page.keyboard.type(title);
  await page.keyboard.press('Enter');
  await expect(panel).toBeHidden();
  await expect(page.getByRole('region', { name: 'Notifications' }).getByText(title)).toBeVisible();
});

test('a form error moves the focus to the field, also when the server reports it', async ({ page }) => {
  await page.goto('/projects/new');
  const field = page.getByLabel('Name');
  const submit = page.getByRole('button', { name: 'Create project' });

  await submit.click();
  await expect(field).toBeFocused();
  await expect(field).toHaveAttribute('aria-invalid', 'true');

  await failRequests(page, `${API_BASE_URL}/projects`, { method: 'POST', status: 409, code: 'PROJECT_NAME_CONFLICT' });
  await field.fill('A name');
  await submit.click();
  await expect(field).toHaveAccessibleDescription(/already exists/);
  await expect(field).toBeFocused();
});

for (const [name, firstField] of [['document', 'Title'], ['agent profile', 'Name']]) {
  test(`editing in place keeps the focus: ${name}`, async ({ page }) => {
    await openScreen(page, name);
    const edit = page.getByRole('button', { name: 'Edit', exact: true });
    await edit.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('textbox', { name: firstField, exact: true })).toBeFocused();
    await page.getByRole('button', { name: 'Cancel' }).press('Enter');
    await expect(edit).toBeFocused();
  });
}
