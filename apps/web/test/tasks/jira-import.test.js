// @vitest-environment jsdom
// Import from Jira on the tasks pages (ADR-007), against the fake API.
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { RouterContext } from 'next/dist/shared/lib/router-context.shared-runtime.js';

import { ERROR_CODE_MESSAGES } from '../../src/api/error-messages.js';
import { ToastProvider } from '../../src/components/toast/toast-provider.js';
import { makeProject } from '../projects/fake-projects-api.js';

import { createFakeTasksApi, makeJiraImport, makeTask } from './fake-tasks-api.js';

const router = vi.hoisted(() => ({ pathname: '/tasks', query: {}, asPath: '/tasks', isReady: true, push: null, replace: null }));
vi.mock('next/router', () => ({ useRouter: () => router }));

const { default: TasksPage } = await import('../../src/pages/tasks.js');
const { default: ProjectTasksPage } = await import('../../src/pages/projects/[projectId]/tasks.js');

let api;
let user;

async function open(data, Page = TasksPage) {
  api = createFakeTasksApi(data);
  vi.stubGlobal('fetch', api.fetch);
  render(
    <RouterContext.Provider value={router}>
      <ToastProvider>
        <Page />
      </ToastProvider>
    </RouterContext.Provider>,
  );
  await user.click(await screen.findByRole('button', { name: 'Import from Jira' }));
  return screen.getByRole('dialog', { name: 'Import from Jira' });
}

const requestsTo = (method, path) => api.requests.filter((request) => request.method === method && request.path === path);

beforeEach(() => {
  user = userEvent.setup();
  router.pathname = '/tasks';
  router.query = {};
  router.push = vi.fn(async () => true);
  router.replace = vi.fn(async () => true);
});
afterEach(() => vi.unstubAllGlobals());

describe('Import from Jira', () => {
  it('fills in the form with the keyboard; saving creates the task with its address', async () => {
    const jiraImport = makeJiraImport({ dueDate: '2026-12-31', labels: ['backend'], priority: 'high' });
    await open({ jiraImport });
    expect(document.activeElement).toBe(screen.getByLabelText(/Issue key or link/));
    await user.keyboard(' ABC-123 {Enter}');

    const panel = await screen.findByRole('dialog', { name: 'New task' });
    expect(requestsTo('GET', '/tasks/jira-import')[0].query).toEqual({ issue: 'ABC-123' });
    expect(screen.queryByRole('dialog', { name: 'Import from Jira' })).toBeNull();
    expect(within(panel).getByRole('link', { name: 'ABC-123' }).getAttribute('href')).toBe(jiraImport.task.jiraUrl);
    expect(within(panel).queryByText(/Already imported/)).toBeNull();
    const title = within(panel).getByLabelText(/Title/);
    expect(title.value).toBe('From Jira');
    expect(within(panel).getByLabelText('Priority').value).toBe('high');
    expect(within(panel).getByLabelText('Due date').value).toBe('2026-12-31');
    expect(requestsTo('POST', '/tasks')).toEqual([]);

    await user.type(title, ' edited');
    await user.click(within(panel).getByRole('button', { name: 'Create task' }));
    await screen.findByText('Task created');
    expect(requestsTo('POST', '/tasks')[0].body).toEqual({ ...jiraImport.task, title: 'From Jira edited', projectId: null });
  });

  it('creates nothing when the form is closed, and the next new task is empty', async () => {
    await open({ jiraImport: makeJiraImport() });
    await user.keyboard('ABC-123{Enter}');
    const panel = await screen.findByRole('dialog', { name: 'New task' });
    await user.click(within(panel).getByRole('button', { name: 'Cancel' }));
    expect(requestsTo('POST', '/tasks')).toEqual([]);

    await user.click(screen.getByRole('button', { name: 'New task' }));
    const empty = screen.getByRole('dialog', { name: 'New task' });
    expect(within(empty).getByLabelText(/Title/).value).toBe('');
    expect(within(empty).queryByRole('region', { name: 'Import from Jira' })).toBeNull();
    await user.type(within(empty).getByLabelText(/Title/), 'Own');
    await user.click(within(empty).getByRole('button', { name: 'Create task' }));
    await waitFor(() => expect(requestsTo('POST', '/tasks')[0].body.jiraUrl).toBeNull());
  });

  it('keeps the project of a project tab', async () => {
    const project = makeProject({ name: 'Alpha' });
    router.pathname = '/projects/[projectId]/tasks';
    router.query = { projectId: project.id };
    await open({ projects: [project], jiraImport: makeJiraImport() }, ProjectTasksPage);
    await user.keyboard('ABC-123{Enter}');
    const panel = await screen.findByRole('dialog', { name: 'New task' });
    expect(within(panel).getByLabelText('Project').value).toBe(project.id);
  });

  it('says what was changed or left out, and links the task of an earlier import', async () => {
    const notes = [
      { code: 'title_cut', details: [] },
      { code: 'description_cut', details: [] },
      { code: 'description_incomplete', details: ['image or attachment', 'macro'] },
      { code: 'priority_unknown', details: ['Now!'] },
      { code: 'labels_left_out', details: ['a,b'] },
    ];
    const existingTask = { id: '00000000-0000-4000-8000-00000000aaaa', title: 'Earlier' };
    await open({ jiraImport: { ...makeJiraImport(), notes, existingTask } });
    await user.keyboard('ABC-123{Enter}');
    const notice = await screen.findByRole('region', { name: 'Import from Jira' });
    expect(within(notice).getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      'The title was longer than 200 characters and was cut.',
      'The description was longer than 10,000 characters and was cut.',
      'Not taken from the description: image or attachment, macro.',
      'DevPilot does not know the priority “Now!”, so it is set to Medium.',
      'Labels left out: a,b. A task has up to 20 labels of at most 50 characters, without commas.',
    ]);
    expect(within(notice).getByText(/Already imported/)).toBeTruthy();
    expect(within(notice).getByRole('link', { name: 'Earlier' }).getAttribute('href')).toBe(`/tasks?taskId=${existingTask.id}`);
  });

  it.each([
    ['INVALID_JIRA_ISSUE', 422],
    ['JIRA_ISSUE_NOT_FOUND', 404],
  ])('%s marks the field, which gets the focus', async (code, status) => {
    const dialog = await open({ jiraImport: makeJiraImport() });
    api.failNext('GET', /jira-import/, { status, code });
    await user.keyboard('ABC-9{Enter}');
    expect(await within(dialog).findByText(ERROR_CODE_MESSAGES[code])).toBeTruthy();
    const input = within(dialog).getByLabelText(/Issue key or link/);
    expect(input.getAttribute('aria-invalid')).toBe('true');
    await waitFor(() => expect(document.activeElement).toBe(input));
  });

  it('asks for a key when the field is empty', async () => {
    const dialog = await open({ jiraImport: makeJiraImport() });
    await user.keyboard('{Enter}');
    expect(await within(dialog).findByText(ERROR_CODE_MESSAGES.INVALID_JIRA_ISSUE)).toBeTruthy();
  });

  it('names the missing settings', async () => {
    const dialog = await open({});
    api.failNext('GET', /jira-import/, {
      status: 422,
      code: 'JIRA_NOT_CONFIGURED',
      details: [{ field: 'DEVPILOT_JIRA_TOKEN', code: 'missing', message: 'x' }],
    });
    await user.keyboard('ABC-1{Enter}');
    expect((await within(dialog).findByRole('alert')).textContent).toContain(ERROR_CODE_MESSAGES.JIRA_NOT_CONFIGURED);
    expect(within(dialog).getByText('DEVPILOT_JIRA_TOKEN')).toBeTruthy();
  });

  it('keeps what was typed after a failure of Jira', async () => {
    const dialog = await open({ jiraImport: makeJiraImport() });
    api.failNext('GET', /jira-import/, { status: 502, code: 'JIRA_UNAVAILABLE' });
    await user.keyboard('ABC-1{Enter}');
    expect((await within(dialog).findByRole('alert')).textContent).toContain(ERROR_CODE_MESSAGES.JIRA_UNAVAILABLE);
    expect(within(dialog).getByLabelText(/Issue key or link/).value).toBe('ABC-1');
    await user.click(within(dialog).getByRole('button', { name: 'Import' }));
    expect(await screen.findByRole('dialog', { name: 'New task' })).toBeTruthy();
  });

  it('gives up the request when it is closed', async () => {
    const dialog = await open({ jiraImport: makeJiraImport() });
    api.hold();
    await user.keyboard('ABC-1{Enter}');
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await act(async () => api.release());
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe('a second import of the same issue', () => {
  const QUESTION = 'Create another task from this issue?';
  const existing = makeTask({ title: 'Earlier', jiraUrl: 'https://example.atlassian.net/browse/ABC-123' });
  const existingTask = { id: existing.id, title: existing.title };

  /** Opens the form of the import, with a title typed by the owner. */
  async function openForm() {
    await open({ tasks: [existing], jiraImport: { ...makeJiraImport(), existingTask } });
    await user.keyboard('ABC-123{Enter}');
    const panel = await screen.findByRole('dialog', { name: 'New task' });
    await user.type(within(panel).getByLabelText(/Title/), ' edited');
    return panel;
  }
  const submit = (panel) => user.click(within(panel).getByRole('button', { name: 'Create task' }));
  const question = () => screen.queryByRole('dialog', { name: QUESTION });

  it('asks before saving, names the task, and starts on Cancel', async () => {
    const panel = await openForm();
    await submit(panel);
    expect(within(question()).getByText(/“Earlier”/)).toBeTruthy();
    expect(document.activeElement).toBe(within(question()).getByRole('button', { name: 'Cancel' }));
    expect(requestsTo('POST', '/tasks')).toEqual([]);
  });

  it.each(['{Enter}', '{Escape}'])('Cancel with %s keeps the form and its values', async (key) => {
    const panel = await openForm();
    await submit(panel);
    await user.keyboard(key);
    expect(question()).toBeNull();
    expect(screen.getByRole('dialog', { name: 'New task' })).toBe(panel);
    expect(within(panel).getByLabelText(/Title/).value).toBe('From Jira edited');
    expect(document.activeElement).toBe(within(panel).getByRole('button', { name: 'Create task' }));
    expect(requestsTo('POST', '/tasks')).toEqual([]);

    // It asks again the next time.
    await submit(panel);
    expect(question()).toBeTruthy();
  });

  it('Create another task saves the form as it is', async () => {
    await submit(await openForm());
    await user.click(within(question()).getByRole('button', { name: 'Create another task' }));
    await screen.findByText('Task created');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(requestsTo('POST', '/tasks').map(({ body }) => body)).toEqual([
      { ...makeJiraImport().task, title: 'From Jira edited', projectId: null },
    ]);
  });

  it('Open existing task goes to that task and creates nothing', async () => {
    await submit(await openForm());
    await user.click(within(question()).getByRole('button', { name: 'Open existing task' }));
    expect(router.push.mock.calls).toEqual([[`/tasks?taskId=${existing.id}`]]);
    expect(question()).toBeNull();
    expect(requestsTo('POST', '/tasks')).toEqual([]);
  });

  it('checks the form before it asks', async () => {
    const panel = await openForm();
    const title = within(panel).getByLabelText(/Title/);
    await user.clear(title);
    await submit(panel);
    expect(question()).toBeNull();
    expect(title.getAttribute('aria-invalid')).toBe('true');
  });

  it('shows a failed save in the form', async () => {
    const panel = await openForm();
    await submit(panel);
    api.failNext('POST', /^\/tasks$/, { status: 500, code: 'INTERNAL_ERROR' });
    await user.click(within(question()).getByRole('button', { name: 'Create another task' }));
    expect((await within(panel).findByRole('alert')).textContent).toContain('The task was not saved');
    expect(question()).toBeNull();
    expect(within(panel).getByLabelText(/Title/).value).toBe('From Jira edited');
  });

  it('does not ask when the task of that import is edited', async () => {
    const panel = await openForm();
    await user.click(within(panel).getByRole('button', { name: 'Cancel' }));
    await user.click(screen.getByRole('button', { name: 'Earlier' }));
    const edit = screen.getByRole('dialog', { name: 'Edit task' });
    await user.type(within(edit).getByLabelText(/Title/), ' v2');
    await user.click(within(edit).getByRole('button', { name: 'Save changes' }));
    await screen.findByText('Task saved');
    expect(question()).toBeNull();
  });
});

it('the panel of an imported task links its Jira issue', async () => {
  const task = makeTask({ title: 'Imported', jiraUrl: 'https://example.atlassian.net/browse/ABC-5' });
  api = createFakeTasksApi({ tasks: [task] });
  vi.stubGlobal('fetch', api.fetch);
  render(
    <RouterContext.Provider value={router}>
      <ToastProvider>
        <TasksPage />
      </ToastProvider>
    </RouterContext.Provider>,
  );
  await user.click(await screen.findByRole('button', { name: 'Imported' }));
  const panel = screen.getByRole('dialog', { name: 'Edit task' });
  expect(within(panel).getByRole('link', { name: 'ABC-5' }).getAttribute('href')).toBe(task.jiraUrl);
});
