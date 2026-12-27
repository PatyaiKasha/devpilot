// Agent runs (issues #182 and #187, ADR-005): start a run in the web
// application, follow it, review and commit its changes, start the next one,
// and cancel another one. Through the real web app,
// API, database and worker; only the CLI is a stand-in, so no subscription is
// needed (apps/worker/test/fake-claude.js).
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { expect, test } from '@playwright/test';

import { createWorkspace, git } from '../apps/worker/test/workspace.js';

import { E2E_DATABASE_URL, LOCAL_API_ORIGIN } from './servers.js';
import { collectErrors, createRecord, expectAccessible, useLocalInstallation } from './support.js';

const WORKER = fileURLToPath(new URL('../apps/worker/src/worker.js', import.meta.url));
const LOCAL_API = { baseUrl: `${LOCAL_API_ORIGIN}/api/v1` };

/**
 * One worker for one database: the tests of this file share it and run in
 * order, each one going on where the last one stopped. Every accessibility
 * check takes seconds on a busy computer, so a test has one at most.
 */
test.describe.configure({ mode: 'serial' });

let workspace;
let worker;
let output = '';
/** The first run: its project and the address of its page. */
let first;
/** The address of the run that the folder with uncommitted changes refused. */
let refusedUrl;
/** The run with two other agents: its address and their names. */
let orchestrated;

/** The warning of the four places that wait for a worker (issue #196). */
const workerWarning = (page) => page.getByText('The worker is not running');

function startWorker() {
  const { HOME, PATH } = process.env;
  worker = spawn(process.execPath, [WORKER], {
    env: {
      HOME,
      PATH,
      AUTH_ADAPTER: 'local',
      DATABASE_URL: E2E_DATABASE_URL,
      PROJECT_ROOTS: workspace.root,
      CLAUDE_CODE_PATH: workspace.fakeClaude({ scenario: 'journey' }),
    },
  });
  for (const stream of [worker.stdout, worker.stderr]) stream.on('data', (chunk) => (output += chunk));
  worker.exited = new Promise((resolve) => worker.on('exit', resolve));
}

async function stopWorker() {
  worker?.kill('SIGTERM');
  await worker?.exited;
}

const statusOf = (page) => page.getByRole('region', { name: 'Status' }).getByRole('status');
const commits = () => git(workspace.project, 'log', '--oneline').trim().split('\n');

async function createProject(request, name) {
  return createRecord(request, 'projects', { name, localPath: workspace.project }, LOCAL_API);
}

test.beforeAll(() => {
  workspace = createWorkspace();
  // The worker takes the author of a commit from the settings of the project.
  git(workspace.project, 'config', 'user.name', 'The Owner');
  git(workspace.project, 'config', 'user.email', 'owner@example.com');
});

test.beforeEach(({ page }) => useLocalInstallation(page));

test.afterAll(async () => {
  await stopWorker();
  workspace?.remove();
});

test('start a run from a project', async ({ page, request }) => {
  const errors = collectErrors(page);
  const stamp = Date.now();
  const project = await createProject(request, `E2E runs ${stamp}`);
  const profile = await createRecord(request, 'agent-profiles', { name: `E2E writer ${stamp}`, role: 'writer', instructions: 'Write.' }, LOCAL_API);
  const status = statusOf(page);

  await page.goto(`/projects/${project.id}`);
  await page.getByRole('link', { name: 'New run' }).click();
  await expect(page.getByRole('combobox', { name: 'Project' })).toHaveValue(project.id);
  await page.getByRole('combobox', { name: 'Agent profile' }).selectOption(profile.name);
  await page.getByRole('textbox', { name: 'Request' }).fill('E2E: change the files.');
  await expect(page.getByRole('region', { name: 'Before you start' })).toContainText('sent to Anthropic');
  await expect(workerWarning(page)).toBeVisible();
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Start run' }).click();

  await expect(page).toHaveURL(/\/runs\/[0-9a-f-]{36}$/);
  await expect(status).toHaveText('Queued');
  first = { projectId: project.id, url: page.url() };
  expect(errors).toEqual([]);
});

test('without a worker the run waits, and its address says so', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto(first.url);
  await expect(statusOf(page)).toHaveText('Queued');
  await expect(workerWarning(page)).toBeVisible();
  await expect(page.getByText('pnpm local:start')).toBeVisible();
  await expectAccessible(page);
  expect(errors).toEqual([]);
});

test('without a worker the list of runs says so', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto(`/runs?projectId=${first.projectId}`);
  await expect(page.getByRole('table', { name: 'Runs' })).toContainText('Queued');
  await expect(workerWarning(page)).toBeVisible();
  await expectAccessible(page);
  expect(errors).toEqual([]);
});

test('the worker takes the run, and the open page follows without a reload', async ({ page }) => {
  const errors = collectErrors(page);
  const status = statusOf(page);
  await page.goto(first.url);
  await expect(status).toHaveText('Queued');
  await expect(workerWarning(page)).toBeVisible();

  startWorker();
  await expect(status, output).toHaveText('Completed', { timeout: 30_000 });
  await expect(workerWarning(page)).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Status' })).not.toBeFocused();
  const events = page.getByRole('region', { name: 'Events' });
  await expect(events).toContainText('Working on <b>it</b>. <img src=x');
  await expect(events).toContainText('Edited a.txt');
  await expect(events).toContainText('Denied: read .env');
  await expect(page.getByRole('region', { name: 'Result' })).toContainText('All done.');
  expect(errors).toEqual([]);
});

test('the result is formatted, and nothing in it is loaded, opened or run', async ({ page }) => {
  const errors = collectErrors(page);
  const requests = [];
  page.on('request', (sent) => requests.push(sent.url()));
  await page.goto(first.url);

  const result = page.getByRole('region', { name: 'Result' });
  await expect(result.getByRole('heading', { name: 'What I did', level: 4 })).toBeVisible();
  await expect(result.locator('strong')).toHaveText('three files');
  await expect(result.getByRole('listitem')).toHaveText(['first', 'second']);
  await expect(result.locator('pre')).toContainText('a long line of code');

  await expect(result).toContainText('![pixel](https://image.example/?q=secret)');
  await expect(result).toContainText('<img src="https://html.example/x" onerror="document.title=1">');
  await expect(result).toContainText('Read the docs (https://docs.example/a?b=c) or this (javascript:document.title=1).');
  await expect(result.locator('img, a')).toHaveCount(0);
  await result.getByText('Read the docs').click();
  await expect(page).toHaveURL(first.url);
  await expect(page).not.toHaveTitle('1');
  expect(requests.filter((url) => new URL(url).hostname.endsWith('.example'))).toEqual([]);
  expect(errors).toEqual([]);
});

test('review what the run changed', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto(first.url);

  // The file that runs later comes first and is marked; the diff is text.
  const files = page.getByRole('list', { name: 'Changed files' }).getByRole('listitem');
  await expect(files).toHaveText([/^Added\s*package\.json\s*Runs later: build or package file$/, /a\.txt$/, /new\.txt$/]);
  const diff = page.getByRole('region', { name: 'Diff' });
  await expect(diff).toContainText('-original');
  await expect(diff).toContainText('+changed');
  await expect(diff).toContainText('echo <img src=x>');
  await expect(page.getByRole('main').locator('img')).toHaveCount(0);
  await expectAccessible(page);

  // Nothing is committed or reverted until the owner asks for it.
  expect(commits()).toHaveLength(1);
  expect(readFileSync(path.join(workspace.project, 'a.txt'), 'utf8')).toBe('changed\n');
  expect(errors).toEqual([]);
});

test('the list of runs finds the run by its project', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto(`/runs?projectId=${first.projectId}`);
  const table = page.getByRole('table', { name: 'Runs' });
  await expect(table.getByRole('row')).toHaveCount(2); // header + 1
  await expect(table).toContainText('Completed');
  await expect(workerWarning(page)).toHaveCount(0);
  await expectAccessible(page);
  await table.getByRole('link').click();
  await expect(page).toHaveURL(first.url);
  await expect(statusOf(page)).toHaveText('Completed');
  expect(errors).toEqual([]);
});

test('commit the changes of the run from its page', async ({ page }) => {
  const errors = collectErrors(page);
  await stopWorker();
  await page.goto(first.url);

  const commit = page.getByRole('region', { name: 'Commit' });
  await commit.getByRole('button', { name: 'Commit changes' }).click();
  const dialog = page.getByRole('dialog', { name: 'Commit these changes?' });
  await expect(dialog).toContainText('3 files in one commit');
  await expect(dialog.getByRole('list', { name: 'Files that run later' })).toHaveText('package.json');
  await expect(dialog.getByRole('textbox', { name: 'Commit message' })).toHaveValue('Change two files\n\nThe texts are new.');
  await expect(dialog.getByRole('status')).toContainText('wrote this message from the changes');
  await expectAccessible(page);
  await dialog.getByRole('textbox', { name: 'Commit message' }).fill('Reviewed <b>changes</b>');
  await dialog.getByRole('button', { name: 'Commit', exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(commit).toContainText('The worker is not running, so the commit waits');
  expect(errors).toEqual([]);
});

test('the commit waits for the worker, and the open page shows when it was made', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto(first.url);
  const commit = page.getByRole('region', { name: 'Commit' });
  await expect(commit.getByText('The worker is not running')).toBeVisible();
  await expectAccessible(page);
  expect(commits()).toHaveLength(1);

  startWorker();
  await expect(commit, output).toContainText('Committed as', { timeout: 30_000 });
  await expect(workerWarning(page)).toHaveCount(0);
  const [hash, subject, author] = git(workspace.project, 'log', '-1', '--format=%H|%s|%an').trim().split('|');
  expect([subject, author]).toEqual(['Reviewed <b>changes</b>', 'The Owner']);
  await expect(commit).toContainText(hash.slice(0, 7));
  expect(commits()).toHaveLength(2);
  expect(git(workspace.project, 'status', '--porcelain')).toBe('');
  expect(errors).toEqual([]);
});

test('the page of the committed run shows the commit and offers no other', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto(first.url);
  const commit = page.getByRole('region', { name: 'Commit' });
  await expect(commit).toContainText(git(workspace.project, 'log', '-1', '--format=%H').slice(0, 7));
  await expect(commit.getByRole('button')).toHaveCount(0);
  await expectAccessible(page);
  expect(errors).toEqual([]);
});

test('the folder is clean after the commit, so the next run starts', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto(first.url);
  await page.getByRole('link', { name: 'New run like this' }).click();
  await page.getByRole('textbox', { name: 'Request' }).fill('E2E: change the files again.');
  await page.getByRole('button', { name: 'Start run' }).click();
  await expect(page).toHaveURL(/\/runs\/[0-9a-f-]{36}$/);
  await expect(statusOf(page), output).toHaveText('Completed', { timeout: 30_000 });
  await expect(page.getByText('No files were changed.')).toBeVisible();

  await page.goto(`/runs?projectId=${first.projectId}`);
  await expect(page.getByRole('table', { name: 'Runs' }).getByRole('row')).toHaveCount(3); // header + 2
  expect(errors).toEqual([]);
});

test('a folder with uncommitted changes is refused', async ({ page, request }) => {
  const errors = collectErrors(page);
  const stamp = Date.now();
  const project = await createProject(request, `E2E cancel ${stamp}`);
  const profile = await createRecord(request, 'agent-profiles', { name: `E2E waiter ${stamp}`, role: 'writer', instructions: 'Wait.' }, LOCAL_API);
  const status = statusOf(page);
  writeFileSync(path.join(workspace.project, 'mine.txt'), 'not committed\n');

  await page.goto(`/agents/${profile.id}`);
  await page.getByRole('link', { name: 'New run' }).click();
  await page.getByRole('combobox', { name: 'Project' }).selectOption(project.name);
  await page.getByRole('textbox', { name: 'Request' }).fill('E2E: wait.');
  await page.getByRole('button', { name: 'Start run' }).click();
  await expect(status, output).toHaveText('Failed', { timeout: 30_000 });
  await expect(page.getByText(/Commit or stash them, then start a new run/)).toBeVisible();
  refusedUrl = page.url();
  expect(errors).toEqual([]);
});

test('after a commit by the owner a run starts, and is cancelled', async ({ page }) => {
  const errors = collectErrors(page);
  const status = statusOf(page);
  await page.goto(refusedUrl);

  git(workspace.project, 'add', '.');
  git(workspace.project, 'commit', '-qm', 'reviewed');
  await page.getByRole('link', { name: 'New run like this' }).click();
  await page.getByRole('textbox', { name: 'Request' }).fill('E2E: wait.');
  await page.getByRole('button', { name: 'Start run' }).click();
  await expect(status).toHaveText('Running', { timeout: 30_000 });
  await expect(page.getByRole('region', { name: 'Events' })).toContainText('Wrote new.txt');

  await page.getByRole('button', { name: 'Cancel run' }).click();
  const dialog = page.getByRole('dialog', { name: 'Cancel this run?' });
  await expect(dialog.getByRole('button', { name: 'Keep running' })).toBeFocused();
  await dialog.getByRole('button', { name: 'Cancel run' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('region', { name: 'Status' })).toBeFocused();
  await expect(status).toHaveText('Cancelled', { timeout: 30_000 });
  await expect(page.getByText('The run was cancelled and the agent was stopped.')).toBeVisible();
  await expect(page.getByRole('region', { name: 'Changes' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Cancel run' })).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('a run with two other agents starts from the form', async ({ page, request }) => {
  const errors = collectErrors(page);
  const stamp = Date.now();
  // What the cancelled run left behind.
  git(workspace.project, 'add', '.');
  git(workspace.project, 'commit', '-qm', 'reviewed again', '--allow-empty');
  const profileOf = (name) =>
    createRecord(request, 'agent-profiles', { name: `E2E ${name} ${stamp}`, role: name, instructions: 'Work.' }, LOCAL_API);
  const [lead, builder, reviewer] = [await profileOf('lead'), await profileOf('builder'), await profileOf('reviewer')];

  await page.goto(`/runs/new?projectId=${first.projectId}&agentProfileId=${lead.id}`);
  const agents = page.getByRole('group', { name: 'Other agents' });
  await agents.getByRole('checkbox', { name: builder.name, exact: true }).check();
  await agents.getByRole('checkbox', { name: `Can edit files (${builder.name})` }).check();
  await agents.getByRole('checkbox', { name: reviewer.name, exact: true }).check();
  await expect(page.getByRole('textbox', { name: 'Time limit in minutes' })).toHaveValue('30');
  await page.getByRole('textbox', { name: 'Request' }).fill('E2E: work together.');
  await page.getByRole('button', { name: 'Start run' }).click();
  await expect(page).toHaveURL(/\/runs\/[0-9a-f-]{36}$/);
  await expect(statusOf(page), output).toHaveText('Completed', { timeout: 30_000 });
  orchestrated = { url: page.url(), lead: lead.name, builder: builder.name, reviewer: reviewer.name };
  expect(errors).toEqual([]);
});

test('its page shows which agent did what', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto(orchestrated.url);
  const events = page.getByRole('region', { name: 'Events' });
  const builder = events.getByRole('group', { name: `1. ${orchestrated.lead} → ${orchestrated.builder}` });
  const reviewer = events.getByRole('group', { name: `2. ${orchestrated.lead} → ${orchestrated.reviewer}` });
  await expect(builder).toContainText('Finished');
  await expect(builder).toContainText('Wrote team.txt');
  await expect(builder).toContainText('I wrote team.txt.');
  await expect(builder).not.toContainText('a.txt.');
  await expect(reviewer).toContainText('Look at <b>a.txt</b>.');
  await expect(reviewer).toContainText('Denied: read .env');
  await expect(reviewer).toContainText('It looks right.');
  await expect(builder).toContainText(`Asked by ${orchestrated.lead}`);
  await expect(events.getByRole('listitem').filter({ hasText: 'Two agents can do this.' })).toContainText(orchestrated.lead);
  const details = page.getByRole('complementary', { name: 'Details' });
  await expect(details.getByRole('listitem')).toHaveText([/builder.*Can edit$/, /reviewer.*Read only$/]);
  await expectAccessible(page);

  // By keyboard: a group closes, and its steps are out of the way.
  await builder.locator('summary').focus();
  await page.keyboard.press('Enter');
  await expect(builder.getByText('I wrote team.txt.')).toBeHidden();
  expect(errors).toEqual([]);
});

test('"New run like this" brings the agents along', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto(orchestrated.url);
  await page.getByRole('link', { name: 'New run like this' }).click();
  const agents = page.getByRole('group', { name: 'Other agents' });
  await expect(agents.getByRole('checkbox', { name: `Can edit files (${orchestrated.builder})` })).toBeChecked();
  await expect(agents.getByRole('checkbox', { name: `Can edit files (${orchestrated.reviewer})` })).not.toBeChecked();
  expect(errors).toEqual([]);
});
