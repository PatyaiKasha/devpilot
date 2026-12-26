// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { RouterContext } from 'next/dist/shared/lib/router-context.shared-runtime.js';

import { ERROR_CODE_MESSAGES } from '../../src/api/error-messages.js';
import { ToastProvider } from '../../src/components/toast/toast-provider.js';
import { makeProject } from '../projects/fake-projects-api.js';

import { createFakeTasksApi, makeTask } from './fake-tasks-api.js';

const router = vi.hoisted(() => ({
  pathname: '/tasks',
  query: {},
  asPath: '/tasks',
  isReady: true,
  push: null,
  replace: null,
}));
vi.mock('next/router', () => ({ useRouter: () => router }));

const { default: TasksPage } = await import('../../src/pages/tasks.js');
const { default: ProjectTasksPage } = await import('../../src/pages/projects/[projectId]/tasks.js');

let api;

function useApi(data) {
  api = createFakeTasksApi(data);
  vi.stubGlobal('fetch', api.fetch);
  return api;
}

function renderPage(Page, { pathname = '/tasks', query = {} } = {}) {
  router.pathname = pathname;
  router.query = query;
  const tree = () => (
    <RouterContext.Provider value={router}>
      <ToastProvider>
        <Page />
      </ToastProvider>
    </RouterContext.Provider>
  );
  const view = render(tree());
  return {
    ...view,
    navigate(nextQuery) {
      router.query = nextQuery;
      view.rerender(tree());
    },
  };
}

const requestsTo = (method, path) => api.requests.filter((r) => r.method === method && r.path === path);
const rowOf = (title) => screen.getByRole('button', { name: title }).closest('tr');
const titles = (table) =>
  within(table)
    .getAllByRole('row')
    .slice(1)
    .map((row) => within(row).getAllByRole('button')[0].textContent);
const SHALLOW = { shallow: true, scroll: false };

beforeEach(() => {
  router.isReady = true;
  router.push = vi.fn(async () => true);
  router.replace = vi.fn(async () => true);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Tasks page', () => {
  it('shows a loading state, then every task with its project, status, priority and due date', async () => {
    const alpha = makeProject({ name: 'Alpha' });
    const old = makeProject({ name: 'Old', status: 'archived' });
    useApi({
      projects: [alpha, old],
      tasks: [
        makeTask({ title: 'Global one', priority: 'urgent', dueDate: '2026-12-20', labels: ['docs'] }),
        makeTask({ title: 'Alpha one', projectId: alpha.id, status: 'in_progress' }),
        makeTask({ title: 'Old one', projectId: old.id, status: 'done' }),
        makeTask({ title: 'Gone', archivedAt: '2026-12-02T10:00:00.000Z' }),
      ],
    });
    api.hold();
    renderPage(TasksPage);

    expect(screen.getByRole('status').getAttribute('aria-busy')).toBe('true');
    act(() => api.release());

    const table = await screen.findByRole('table', { name: 'Tasks' });
    expect(titles(table)).toEqual(['Old one', 'Alpha one', 'Global one']);
    expect(within(rowOf('Global one')).getByText('No project')).toBeTruthy();
    expect(within(rowOf('Global one')).getByText('docs')).toBeTruthy();
    expect(within(rowOf('Global one')).getByLabelText('Priority of “Global one”').value).toBe('urgent');
    expect(rowOf('Global one').querySelector('time[datetime="2026-12-20"]')).toBeTruthy();
    expect(within(rowOf('Alpha one')).getByLabelText('Status of “Alpha one”').value).toBe('in_progress');
    await waitFor(() => {
      expect(within(rowOf('Alpha one')).getByRole('link', { name: 'Alpha' }).getAttribute('href')).toBe(
        `/projects/${alpha.id}/tasks`,
      );
    });
    expect(within(rowOf('Old one')).getByRole('link', { name: 'Old (archived)' })).toBeTruthy();
    expect(within(table).queryByText('Gone')).toBeNull();

    expect(requestsTo('GET', '/tasks')[0].query).toEqual({
      page: '1',
      pageSize: '20',
      sortBy: 'updatedAt',
      sortOrder: 'desc',
    });
    expect(requestsTo('GET', '/projects')[0].query).toMatchObject({ status: 'all', pageSize: '100', sortBy: 'name' });
  });

  it('names and offers every project when there are more than 100 (#147)', async () => {
    const projects = Array.from({ length: 201 }, (_, index) =>
      makeProject({ name: `Project ${String(index + 1).padStart(3, '0')}` }),
    );
    const last = projects.at(-1);
    useApi({ projects, tasks: [makeTask({ title: 'Of the last', projectId: last.id })] });
    renderPage(TasksPage);

    await screen.findByRole('table', { name: 'Tasks' });
    expect(await within(rowOf('Of the last')).findByText('Project 201')).toBeTruthy();
    const offered = [...screen.getByLabelText('Project').options].map((option) => option.textContent);
    expect(offered).toEqual(expect.arrayContaining(projects.map((project) => project.name)));
    expect(requestsTo('GET', '/projects').map((request) => request.query.page)).toEqual(['1', '2', '3']);
  });

  it('waits for the router before loading', async () => {
    useApi();
    router.isReady = false;
    renderPage(TasksPage);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(requestsTo('GET', '/tasks')).toHaveLength(0);
  });

  it('loads the list the URL describes, global tasks included, and shows it in the controls', async () => {
    const alpha = makeProject({ name: 'Alpha' });
    useApi({
      projects: [alpha],
      tasks: [
        makeTask({ title: 'Global high', priority: 'high', dueDate: '2026-12-10' }),
        makeTask({ title: 'Global low', priority: 'low', dueDate: '2026-12-10' }),
        makeTask({ title: 'Project high', priority: 'high', projectId: alpha.id, dueDate: '2026-12-10' }),
      ],
    });
    renderPage(TasksPage, {
      query: {
        projectId: 'null',
        priority: 'high',
        dueAfter: '2026-12-01',
        dueBefore: '2026-12-31',
        sortBy: 'priority',
        sortOrder: 'desc',
      },
    });

    expect(titles(await screen.findByRole('table'))).toEqual(['Global high']);
    expect(requestsTo('GET', '/tasks')[0].query).toMatchObject({
      projectId: 'null',
      priority: 'high',
      dueAfter: '2026-12-01',
      dueBefore: '2026-12-31',
      sortBy: 'priority',
    });
    expect(screen.getByLabelText('Project').value).toBe('null');
    expect(screen.getByLabelText('Priority').value).toBe('high');
    expect(screen.getByLabelText('Status').value).toBe('');
    expect(screen.getByLabelText('Due from').value).toBe('2026-12-01');
    expect(screen.getByLabelText('Sort by').value).toBe('priority:desc');
  });

  it('combines filters in the URL, starting at page 1, and clears them', async () => {
    const alpha = makeProject({ name: 'Alpha' });
    useApi({ projects: [alpha], tasks: [makeTask({ title: 'One' })] });
    const view = renderPage(TasksPage, { query: { page: '2', sortBy: 'createdAt', sortOrder: 'asc' } });
    await screen.findByRole('heading', { name: 'This page is empty' });
    expect(screen.queryByRole('button', { name: 'Clear filters' })).toBeNull();

    await userEvent.selectOptions(screen.getByLabelText('Status'), 'done');
    expect(router.push).toHaveBeenLastCalledWith(
      { pathname: '/tasks', query: { status: 'done', sortBy: 'createdAt', sortOrder: 'asc' } },
      undefined,
      SHALLOW,
    );

    await screen.findByRole('option', { name: 'Alpha' });
    view.navigate({ status: 'done', sortBy: 'createdAt', sortOrder: 'asc' });
    await userEvent.selectOptions(screen.getByLabelText('Project'), 'Alpha');
    expect(router.push).toHaveBeenLastCalledWith(
      { pathname: '/tasks', query: { projectId: alpha.id, status: 'done', sortBy: 'createdAt', sortOrder: 'asc' } },
      undefined,
      SHALLOW,
    );

    await screen.findByRole('heading', { name: 'No tasks match these filters' });
    await userEvent.click(screen.getAllByRole('button', { name: 'Clear filters' })[0]);
    expect(router.push).toHaveBeenLastCalledWith(
      { pathname: '/tasks', query: { sortBy: 'createdAt', sortOrder: 'asc' } },
      undefined,
      SHALLOW,
    );
  });

  it('applies the search on Enter, replacing the history entry', async () => {
    useApi({ tasks: [makeTask({ title: 'One' })] });
    renderPage(TasksPage);
    await screen.findByRole('table');
    await userEvent.type(screen.getByLabelText('Search tasks'), ' docs {Enter}');
    expect(router.replace).toHaveBeenLastCalledWith({ pathname: '/tasks', query: { q: 'docs' } }, undefined, SHALLOW);
    expect(router.push).not.toHaveBeenCalled();
  });

  it('shows the first-use empty state and the load error with Try again', async () => {
    useApi();
    api.failNext('GET', /^\/tasks$/, { status: 500, code: 'INTERNAL_ERROR' });
    renderPage(TasksPage);

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain(ERROR_CODE_MESSAGES.INTERNAL_ERROR);
    expect(alert.textContent).toContain('req_fake');
    await userEvent.click(within(alert).getByRole('button', { name: 'Try again' }));

    expect(await screen.findByRole('heading', { level: 2, name: 'No tasks yet' })).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Create task' }));
    expect(screen.getByRole('dialog', { name: 'New task' })).toBeTruthy();
  });

  it('creates a global task in the side panel and shows it in the list', async () => {
    const alpha = makeProject({ name: 'Alpha' });
    useApi({ projects: [alpha, makeProject({ name: 'Old', status: 'archived' })] });
    renderPage(TasksPage);
    await screen.findByRole('heading', { name: 'No tasks yet' });

    await userEvent.click(screen.getByRole('button', { name: 'New task' }));
    const panel = screen.getByRole('dialog', { name: 'New task' });
    const project = within(panel).getByLabelText('Project');
    expect(project.value).toBe('');
    // Only active projects can take a new task.
    expect(within(project).getAllByRole('option').map((option) => option.textContent)).toEqual(['No project', 'Alpha']);

    await userEvent.click(within(panel).getByRole('button', { name: 'Create task' }));
    expect(within(panel).getByText('Enter a task title.')).toBeTruthy();
    expect(requestsTo('POST', '/tasks')).toHaveLength(0);

    await userEvent.type(within(panel).getByLabelText(/Title/), 'Write docs');
    await userEvent.selectOptions(within(panel).getByLabelText('Priority'), 'high');
    await userEvent.type(within(panel).getByLabelText('Due date'), '2026-12-24');
    await userEvent.type(within(panel).getByLabelText('Labels'), 'docs, writing');
    await userEvent.click(within(panel).getByRole('button', { name: 'Create task' }));

    expect(await screen.findByText('Task created')).toBeTruthy();
    expect(requestsTo('POST', '/tasks')[0].body).toEqual({
      title: 'Write docs',
      description: null,
      projectId: null,
      priority: 'high',
      dueDate: '2026-12-24',
      labels: ['docs', 'writing'],
      jiraUrl: null,
    });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(titles(await screen.findByRole('table'))).toEqual(['Write docs']);
  });

  it('shows a project error on the Project field', async () => {
    const alpha = makeProject({ name: 'Alpha' });
    useApi({ projects: [alpha] });
    renderPage(TasksPage);
    await screen.findByRole('heading', { name: 'No tasks yet' });
    await userEvent.click(screen.getByRole('button', { name: 'New task' }));
    const panel = screen.getByRole('dialog', { name: 'New task' });
    await within(panel).findByRole('option', { name: 'Alpha' });
    await userEvent.type(within(panel).getByLabelText(/Title/), 'A');
    await userEvent.selectOptions(within(panel).getByLabelText('Project'), 'Alpha');
    api.failNext('POST', /^\/tasks$/, { status: 422, code: 'PROJECT_ARCHIVED' });
    await userEvent.click(within(panel).getByRole('button', { name: 'Create task' }));

    const field = within(panel).getByLabelText('Project');
    await waitFor(() => expect(field.getAttribute('aria-invalid')).toBe('true'));
    expect(within(panel).getByText(ERROR_CODE_MESSAGES.PROJECT_ARCHIVED)).toBeTruthy();
    expect(document.activeElement).toBe(field);
  });

  it('opens a task to edit it and sends only the changed fields', async () => {
    const alpha = makeProject({ name: 'Alpha' });
    const task = makeTask({ title: 'Draft', projectId: alpha.id, labels: ['a'], status: 'in_review' });
    useApi({ projects: [alpha], tasks: [task] });
    renderPage(TasksPage);

    await userEvent.click(await screen.findByRole('button', { name: 'Draft' }));
    const panel = screen.getByRole('dialog', { name: 'Edit task' });
    expect(within(panel).getByText('In review')).toBeTruthy();
    const save = within(panel).getByRole('button', { name: 'Save changes' });
    expect(save.disabled).toBe(true);
    await waitFor(() => expect(within(panel).getByLabelText('Project').value).toBe(alpha.id));

    const title = within(panel).getByLabelText(/Title/);
    await userEvent.clear(title);
    await userEvent.type(title, 'Final');
    await userEvent.selectOptions(within(panel).getByLabelText('Project'), 'No project');
    await userEvent.click(save);

    expect(await screen.findByText('Task saved')).toBeTruthy();
    expect(requestsTo('PATCH', `/tasks/${task.id}`)[0].body).toEqual({ title: 'Final', projectId: null });
    expect(await screen.findByRole('button', { name: 'Final' })).toBeTruthy();
  });

  it('suggests the labels of other tasks; Escape closes the list before the panel', async () => {
    useApi({ tasks: [makeTask({ labels: ['backlog'] }), makeTask({ labels: ['Backend', 'docs'] }), makeTask({ labels: ['Backend'] })] });
    renderPage(TasksPage);
    await screen.findByRole('table');
    await userEvent.click(screen.getByRole('button', { name: 'New task' }));
    const panel = screen.getByRole('dialog', { name: 'New task' });
    const suggestionRequests = () => requestsTo('GET', '/tasks').filter(({ query }) => query.pageSize === '100');
    expect(suggestionRequests()).toHaveLength(0);

    const labels = within(panel).getByLabelText('Labels');
    await userEvent.type(labels, 'back');
    const listbox = await within(panel).findByRole('listbox', { name: 'Labels suggestions' });
    expect(within(listbox).getAllByRole('option').map((option) => option.textContent)).toEqual(['Backend', 'backlog']);
    expect(suggestionRequests().map(({ query }) => query)).toEqual([
      { sortBy: 'updatedAt', sortOrder: 'desc', page: '1', pageSize: '100' },
    ]);

    await userEvent.keyboard('{Escape}');
    expect(within(panel).queryByRole('listbox')).toBeNull();
    expect(screen.getByRole('dialog', { name: 'New task' })).toBeTruthy();
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
    expect(labels.value).toBe('back');
  });

  it('removes a label', async () => {
    const task = makeTask({ title: 'Draft', labels: ['a', 'b'] });
    useApi({ tasks: [task] });
    renderPage(TasksPage);
    await userEvent.click(await screen.findByRole('button', { name: 'Draft' }));
    const panel = screen.getByRole('dialog', { name: 'Edit task' });
    await userEvent.click(within(panel).getByRole('button', { name: 'Remove a' }));
    await userEvent.click(within(panel).getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByText('Task saved')).toBeTruthy();
    expect(requestsTo('PATCH', `/tasks/${task.id}`)[0].body).toEqual({ labels: ['b'] });
  });

  it('changes status and priority in place', async () => {
    const task = makeTask({ title: 'One' });
    useApi({ tasks: [task] });
    renderPage(TasksPage);
    await screen.findByRole('table');

    api.hold();
    await userEvent.selectOptions(screen.getByLabelText('Status of “One”'), 'done');
    // Disabled while saving, so a second change cannot overtake the first.
    expect(screen.getByLabelText('Status of “One”').disabled).toBe(true);
    expect(screen.getByLabelText('Priority of “One”').disabled).toBe(true);
    act(() => api.release());
    await waitFor(() => expect(rowOf('One').className).toMatch(/closed/));
    expect(screen.getByLabelText('Status of “One”').disabled).toBe(false);
    expect(screen.getByLabelText('Status of “One”').value).toBe('done');
    expect(requestsTo('PATCH', `/tasks/${task.id}/status`)[0].body).toEqual({ status: 'done' });

    await userEvent.selectOptions(screen.getByLabelText('Priority of “One”'), 'urgent');
    await waitFor(() => expect(api.tasks[0].priority).toBe('urgent'));
    expect(requestsTo('PATCH', `/tasks/${task.id}`)[0].body).toEqual({ priority: 'urgent' });
    expect(screen.getByLabelText('Priority of “One”').value).toBe('urgent');
  });

  it('keeps the old status when the change fails and says why', async () => {
    useApi({ tasks: [makeTask({ title: 'One' })] });
    renderPage(TasksPage);
    await screen.findByRole('table');
    api.failNext('PATCH', /\/status$/, { status: 500, code: 'INTERNAL_ERROR' });

    await userEvent.selectOptions(screen.getByLabelText('Status of “One”'), 'done');
    expect(await screen.findByText('The status of “One” was not changed')).toBeTruthy();
    expect(screen.getByText(/req_fake/)).toBeTruthy();
    expect(screen.getByLabelText('Status of “One”').value).toBe('todo');
  });

  it('archives a task after confirmation', async () => {
    useApi({ tasks: [makeTask({ title: 'One' }), makeTask({ title: 'Two' })] });
    renderPage(TasksPage);
    await screen.findByRole('table');

    await userEvent.click(screen.getByRole('button', { name: 'Archive “One”' }));
    let dialog = screen.getByRole('dialog', { name: 'Archive “One”?' });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(requestsTo('POST', /archive/)).toHaveLength(0);

    await userEvent.click(screen.getByRole('button', { name: 'Archive “One”' }));
    dialog = screen.getByRole('dialog', { name: 'Archive “One”?' });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Archive' }));

    expect(await screen.findByText('Task archived')).toBeTruthy();
    await waitFor(() => expect(titles(screen.getByRole('table'))).toEqual(['Two']));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('keeps an archive failure in the dialog, and refreshes the list when the task was already archived', async () => {
    useApi({ tasks: [makeTask({ title: 'One' })] });
    renderPage(TasksPage);
    await screen.findByRole('table');

    api.failNext('POST', /archive$/, { status: 500, code: 'INTERNAL_ERROR' });
    await userEvent.click(screen.getByRole('button', { name: 'Archive “One”' }));
    const dialog = screen.getByRole('dialog');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Archive' }));
    const alert = await within(dialog).findByRole('alert');
    expect(alert.textContent).toContain('req_fake');

    api.tasks[0].archivedAt = '2026-12-02T10:00:00.000Z';
    await userEvent.click(within(dialog).getByRole('button', { name: 'Archive' }));
    expect(await screen.findByText(ERROR_CODE_MESSAGES.ALREADY_ARCHIVED)).toBeTruthy();
    expect(await screen.findByRole('heading', { name: 'No tasks yet' })).toBeTruthy();
  });

  it('deletes a task after confirmation', async () => {
    const [one, two] = [makeTask({ title: 'One' }), makeTask({ title: 'Two' })];
    useApi({ tasks: [one, two] });
    renderPage(TasksPage);
    await screen.findByRole('table');

    await userEvent.click(screen.getByRole('button', { name: 'Delete “One”' }));
    let dialog = screen.getByRole('dialog', { name: 'Delete “One”?' });
    expect(within(dialog).getByText(/cannot be undone/)).toBeTruthy();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(api.requests.filter(({ method }) => method === 'DELETE')).toHaveLength(0);

    await userEvent.click(screen.getByRole('button', { name: 'Delete “One”' }));
    dialog = screen.getByRole('dialog', { name: 'Delete “One”?' });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Delete' }));

    expect(await screen.findByText('Task deleted')).toBeTruthy();
    await waitFor(() => expect(titles(screen.getByRole('table'))).toEqual(['Two']));
    expect(requestsTo('DELETE', `/tasks/${one.id}`)).toHaveLength(1);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('says in the dialog why a task was not deleted, and refreshes the list when it was already deleted', async () => {
    useApi({ tasks: [makeTask({ title: 'One' })] });
    renderPage(TasksPage);
    await screen.findByRole('table');

    api.failNext('DELETE', /./, { status: 409, code: 'TASK_IN_USE' });
    await userEvent.click(screen.getByRole('button', { name: 'Delete “One”' }));
    const dialog = screen.getByRole('dialog');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Delete' }));
    const alert = await within(dialog).findByRole('alert');
    expect(alert.textContent).toContain(ERROR_CODE_MESSAGES.TASK_IN_USE);
    expect(alert.textContent).toContain('req_fake');

    api.tasks.splice(0);
    await userEvent.click(within(dialog).getByRole('button', { name: 'Delete' }));
    expect(await screen.findByText('This task was already deleted.')).toBeTruthy();
    expect(await screen.findByRole('heading', { name: 'No tasks yet' })).toBeTruthy();
  });

  it('deletes a task from its panel; Cancel and a refusal keep the panel and its edits', async () => {
    const one = makeTask({ title: 'One' });
    useApi({ tasks: [one, makeTask({ title: 'Two' })] });
    renderPage(TasksPage);
    await screen.findByRole('table');

    await userEvent.click(screen.getByRole('button', { name: 'One' }));
    const panel = screen.getByRole('dialog', { name: 'Edit task' });
    await userEvent.type(within(panel).getByLabelText(/Title/), ' edited');

    await userEvent.click(within(panel).getByRole('button', { name: 'Delete' }));
    let dialog = screen.getByRole('dialog', { name: 'Delete “One”?' });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog', { name: 'Delete “One”?' })).toBeNull();
    expect(within(panel).getByLabelText(/Title/).value).toBe('One edited');
    expect(requestsTo('DELETE', `/tasks/${one.id}`)).toHaveLength(0);

    api.failNext('DELETE', /./, { status: 409, code: 'TASK_IN_USE' });
    await userEvent.click(within(panel).getByRole('button', { name: 'Delete' }));
    dialog = screen.getByRole('dialog', { name: 'Delete “One”?' });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Delete' }));
    expect((await within(dialog).findByRole('alert')).textContent).toContain(ERROR_CODE_MESSAGES.TASK_IN_USE);
    expect(within(panel).getByLabelText(/Title/).value).toBe('One edited');

    await userEvent.click(within(dialog).getByRole('button', { name: 'Delete' }));
    expect(await screen.findByText('Task deleted')).toBeTruthy();
    await waitFor(() => expect(titles(screen.getByRole('table'))).toEqual(['Two']));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('offers Delete in the panel of an existing task only, and not while it is being saved', async () => {
    useApi({ tasks: [makeTask({ title: 'One' })] });
    renderPage(TasksPage);
    await screen.findByRole('table');

    await userEvent.click(screen.getByRole('button', { name: 'New task' }));
    let panel = screen.getByRole('dialog', { name: 'New task' });
    expect(within(panel).queryByRole('button', { name: 'Delete' })).toBeNull();
    await userEvent.click(within(panel).getByRole('button', { name: 'Cancel' }));

    await userEvent.click(screen.getByRole('button', { name: 'One' }));
    panel = screen.getByRole('dialog', { name: 'Edit task' });
    const remove = within(panel).getByRole('button', { name: 'Delete' });
    expect(remove.disabled).toBe(false);
    await userEvent.type(within(panel).getByLabelText(/Title/), ' edited');
    // Synchronous on purpose: looks at the form before the API answers.
    fireEvent.click(within(panel).getByRole('button', { name: 'Save changes' }));
    expect(remove.disabled).toBe(true);
    expect(await screen.findByText('Task saved')).toBeTruthy();
  });
});

describe('Project Tasks tab', () => {
  const PATHNAME = '/projects/[projectId]/tasks';

  it('lists the project tasks only and creates a task with the project preselected', async () => {
    const alpha = makeProject({ name: 'Alpha' });
    useApi({
      projects: [alpha, makeProject({ name: 'Beta' })],
      tasks: [makeTask({ title: 'Mine', projectId: alpha.id }), makeTask({ title: 'Global' })],
    });
    renderPage(ProjectTasksPage, { pathname: PATHNAME, query: { projectId: alpha.id } });

    expect(await screen.findByRole('heading', { level: 1, name: 'Alpha' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Tasks' }).getAttribute('aria-current')).toBe('page');
    const table = await screen.findByRole('table');
    expect(titles(table)).toEqual(['Mine']);
    expect(within(table).queryByRole('columnheader', { name: 'Project' })).toBeNull();
    expect(screen.queryByLabelText('Project')).toBeNull();
    expect(requestsTo('GET', '/tasks')[0].query).toMatchObject({ projectId: alpha.id });

    await userEvent.selectOptions(screen.getByLabelText('Status'), 'todo');
    expect(router.push).toHaveBeenLastCalledWith(
      { pathname: PATHNAME, query: { status: 'todo', projectId: alpha.id } },
      undefined,
      SHALLOW,
    );

    await userEvent.click(screen.getByRole('button', { name: 'New task' }));
    const panel = screen.getByRole('dialog', { name: 'New task' });
    await waitFor(() => expect(within(panel).getByLabelText('Project').value).toBe(alpha.id));
    await userEvent.type(within(panel).getByLabelText(/Title/), 'Also mine');
    await userEvent.click(within(panel).getByRole('button', { name: 'Create task' }));

    await screen.findByText('Task created');
    expect(requestsTo('POST', '/tasks')[0].body).toMatchObject({ title: 'Also mine', projectId: alpha.id });
    await waitFor(() => expect(titles(screen.getByRole('table'))).toEqual(['Also mine', 'Mine']));
  });

  it('shows the same task in the project tab and the global list', async () => {
    const alpha = makeProject({ name: 'Alpha' });
    useApi({ projects: [alpha], tasks: [makeTask({ title: 'Shared', projectId: alpha.id, status: 'in_review' })] });
    renderPage(ProjectTasksPage, { pathname: PATHNAME, query: { projectId: alpha.id } });
    expect((await screen.findByLabelText('Status of “Shared”')).value).toBe('in_review');
    await userEvent.selectOptions(screen.getByLabelText('Status of “Shared”'), 'done');
    await waitFor(() => expect(api.tasks[0].status).toBe('done'));
    screen.getByRole('table').remove();

    renderPage(TasksPage);
    await waitFor(() => expect(screen.getAllByLabelText('Status of “Shared”').at(-1).value).toBe('done'));
  });

  it('offers no new task in an archived project but keeps its tasks editable', async () => {
    const old = makeProject({ name: 'Old', status: 'archived' });
    useApi({ projects: [old], tasks: [makeTask({ title: 'Leftover', projectId: old.id })] });
    renderPage(ProjectTasksPage, { pathname: PATHNAME, query: { projectId: old.id } });

    expect(await screen.findByRole('region', { name: 'Archived project' })).toBeTruthy();
    expect(await screen.findByRole('table')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'New task' })).toBeNull();
    expect(screen.getByLabelText('Status of “Leftover”').disabled).toBe(false);
  });

  it('shows an archived project with no tasks without a create action', async () => {
    const old = makeProject({ name: 'Old', status: 'archived' });
    useApi({ projects: [old] });
    renderPage(ProjectTasksPage, { pathname: PATHNAME, query: { projectId: old.id } });
    expect(await screen.findByRole('heading', { name: 'No tasks in this project' })).toBeTruthy();
    expect(screen.getByText('This project is archived. Restore it to add tasks.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Create task' })).toBeNull();
  });

  it('shows Project not found for an unknown project', async () => {
    useApi();
    renderPage(ProjectTasksPage, { pathname: PATHNAME, query: { projectId: 'prj_missing' } });
    expect(await screen.findByRole('heading', { name: 'Project not found' })).toBeTruthy();
    expect(requestsTo('GET', '/tasks')).toHaveLength(0);
  });
});
