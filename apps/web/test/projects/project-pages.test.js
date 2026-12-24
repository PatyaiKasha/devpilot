// @vitest-environment jsdom
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { RouterContext } from 'next/dist/shared/lib/router-context.shared-runtime.js';

import { ERROR_CODE_MESSAGES } from '../../src/api/error-messages.js';
import { ToastProvider } from '../../src/components/toast/toast-provider.js';

import { createFakeProjectsApi, makeProject } from './fake-projects-api.js';

const router = vi.hoisted(() => ({
  pathname: '/projects',
  query: {},
  asPath: '/projects',
  isReady: true,
  push: null,
  replace: null,
}));
vi.mock('next/router', () => ({ useRouter: () => router }));

const { default: ProjectsPage } = await import('../../src/pages/projects/index.js');
const { default: NewProjectPage } = await import('../../src/pages/projects/new.js');
const { default: ProjectOverviewPage } = await import('../../src/pages/projects/[projectId]/index.js');
const { default: ProjectSettingsPage } = await import('../../src/pages/projects/[projectId]/settings.js');

let api;

function useApi(projects) {
  api = createFakeProjectsApi(projects);
  vi.stubGlobal('fetch', api.fetch);
  return api;
}

function renderPage(Page, { pathname, query = {} } = {}) {
  router.pathname = pathname;
  router.query = query;
  // The router context lets next/link fill `[projectId]` in hrefs, as in the app.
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
    /** Re-renders as the router would after a navigation to `query`. */
    navigate(nextQuery) {
      router.query = nextQuery;
      view.rerender(tree());
    },
  };
}

const requestsTo = (method, path) => api.requests.filter((r) => r.method === method && r.path === path);

beforeEach(() => {
  router.isReady = true;
  router.push = vi.fn(async () => true);
  router.replace = vi.fn(async () => true);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Projects list', () => {
  it('shows a loading state, then active projects with a link to each', async () => {
    const alpha = makeProject({ name: 'Alpha', description: 'First one', techStack: ['Next.js', 'Node.js'] });
    useApi([alpha, makeProject({ name: 'Old', status: 'archived' })]);
    api.hold();
    renderPage(ProjectsPage, { pathname: '/projects' });

    expect(screen.getByRole('status').getAttribute('aria-busy')).toBe('true');
    act(() => api.release());

    const table = await screen.findByRole('table', { name: 'Projects' });
    const link = within(table).getByRole('link', { name: 'Alpha' });
    expect(link.getAttribute('href')).toBe(`/projects/${alpha.id}`);
    expect(within(table).getByText('First one')).toBeTruthy();
    expect(within(table).getByText('Node.js')).toBeTruthy();
    expect(within(table).queryByText('Old')).toBeNull();
    expect(requestsTo('GET', '/projects')[0].query).toEqual({
      page: '1',
      pageSize: '20',
      status: 'active',
      sortBy: 'updatedAt',
      sortOrder: 'desc',
    });
    expect(screen.getByRole('link', { name: 'New project' }).getAttribute('href')).toBe('/projects/new');
  });

  it('waits for the router before loading', async () => {
    useApi([]);
    router.isReady = false;
    renderPage(ProjectsPage, { pathname: '/projects' });
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(api.requests).toHaveLength(0);
  });

  it('loads the list described by the URL and keeps the controls in step with it', async () => {
    useApi([makeProject({ name: 'Zeta', status: 'archived' }), makeProject({ name: 'Beta', status: 'archived' })]);
    renderPage(ProjectsPage, {
      pathname: '/projects',
      query: { status: 'archived', sortBy: 'name', sortOrder: 'asc', q: 'ta', bogus: 'x' },
    });

    const rows = within(await screen.findByRole('table')).getAllByRole('row').slice(1);
    expect(rows.map((row) => within(row).getByRole('link').textContent)).toEqual(['Beta', 'Zeta']);
    expect(requestsTo('GET', '/projects')[0].query).toMatchObject({
      status: 'archived',
      sortBy: 'name',
      sortOrder: 'asc',
      q: 'ta',
    });
    expect(screen.getByLabelText('Status').value).toBe('archived');
    expect(screen.getByLabelText('Sort by').value).toBe('name:asc');
    expect(screen.getByLabelText('Search projects').value).toBe('ta');
  });

  it('ignores invalid URL values instead of failing', async () => {
    useApi([makeProject({ name: 'Alpha' })]);
    renderPage(ProjectsPage, { pathname: '/projects', query: { status: 'deleted', page: '0', sortBy: 'status' } });
    await screen.findByRole('table');
    expect(requestsTo('GET', '/projects')[0].query).toMatchObject({ status: 'active', page: '1', sortBy: 'updatedAt' });
  });

  it('puts the status filter and the sort order in the URL, starting at page 1', async () => {
    useApi([makeProject({ name: 'Alpha' })]);
    renderPage(ProjectsPage, { pathname: '/projects', query: { page: '3' } });
    await screen.findByRole('heading', { name: 'This page is empty' });

    await userEvent.selectOptions(screen.getByLabelText('Status'), 'all');
    expect(router.push).toHaveBeenLastCalledWith({ pathname: '/projects', query: { status: 'all' } }, undefined, {
      shallow: true,
      scroll: false,
    });

    await userEvent.selectOptions(screen.getByLabelText('Sort by'), 'name:desc');
    // `desc` is the default order, so the URL leaves it out.
    expect(router.push.mock.lastCall[0].query).toEqual({ sortBy: 'name' });
    await userEvent.selectOptions(screen.getByLabelText('Sort by'), 'createdAt:asc');
    expect(router.push.mock.lastCall[0].query).toEqual({ sortBy: 'createdAt', sortOrder: 'asc' });
  });

  it('searches after a pause in typing, replacing the history entry, and on Enter', async () => {
    useApi([makeProject({ name: 'Alpha' })]);
    renderPage(ProjectsPage, { pathname: '/projects' });
    await screen.findByRole('table');

    await userEvent.type(screen.getByLabelText('Search projects'), '  alp ');
    expect(router.replace).not.toHaveBeenCalled();
    await waitFor(() => expect(router.replace).toHaveBeenCalledOnce());
    expect(router.replace.mock.lastCall[0].query).toEqual({ q: 'alp' });

    router.query = { q: 'alp' };
    await userEvent.clear(screen.getByLabelText('Search projects'));
    await userEvent.type(screen.getByLabelText('Search projects'), 'beta{Enter}');
    expect(router.replace.mock.lastCall[0].query).toEqual({ q: 'beta' });
  });

  it('pages through the results with Previous and Next', async () => {
    useApi(Array.from({ length: 25 }, (_, index) => makeProject({ name: `Project ${index + 1}` })));
    const view = renderPage(ProjectsPage, { pathname: '/projects' });

    const pages = await screen.findByRole('navigation', { name: 'Projects pages' });
    expect(pages.textContent).toContain('Page 1 of 2');
    expect(within(await screen.findByRole('table')).getAllByRole('row')).toHaveLength(21);
    await userEvent.click(within(pages).getByRole('button', { name: 'Next' }));
    expect(router.push.mock.lastCall[0].query).toEqual({ page: '2' });

    view.navigate({ page: '2' });
    await waitFor(() => expect(within(screen.getByRole('table')).getAllByRole('row')).toHaveLength(6));
    expect(within(screen.getByRole('navigation', { name: 'Projects pages' })).getByRole('button', { name: 'Next' }).disabled).toBe(
      true,
    );
  });

  it('shows a first-use empty state with a link to create a project', async () => {
    useApi([]);
    renderPage(ProjectsPage, { pathname: '/projects' });
    expect(await screen.findByRole('heading', { level: 2, name: 'No projects yet' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Create project' }).getAttribute('href')).toBe('/projects/new');
  });

  it('offers to clear a search that finds nothing', async () => {
    useApi([makeProject({ name: 'Alpha' })]);
    renderPage(ProjectsPage, { pathname: '/projects', query: { q: 'zzz', status: 'archived' } });
    await screen.findByRole('heading', { name: 'No projects match your search' });
    await userEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(router.push.mock.lastCall[0].query).toEqual({});
  });

  it('explains an empty archive', async () => {
    useApi([makeProject({ name: 'Alpha' })]);
    renderPage(ProjectsPage, { pathname: '/projects', query: { status: 'archived' } });
    await screen.findByRole('heading', { name: 'No archived projects' });
    await userEvent.click(screen.getByRole('button', { name: 'Show active projects' }));
    expect(router.push.mock.lastCall[0].query).toEqual({});
  });

  it('shows a failed load with its request ID and tries again', async () => {
    useApi([makeProject({ name: 'Alpha' })]);
    api.failNext('GET', /^\/projects$/, { status: 500, code: 'INTERNAL_ERROR' });
    renderPage(ProjectsPage, { pathname: '/projects' });

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain(ERROR_CODE_MESSAGES.INTERNAL_ERROR);
    expect(alert.textContent).toContain('req_fake');
    await userEvent.click(within(alert).getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('link', { name: 'Alpha' })).toBeTruthy();
  });
});

describe('New project', () => {
  it('checks the name before sending anything', async () => {
    useApi([]);
    renderPage(NewProjectPage, { pathname: '/projects/new' });

    await userEvent.type(screen.getByLabelText(/^Name/), '   ');
    await userEvent.type(screen.getByLabelText('Repository URL'), 'ftp://example.com');
    await userEvent.click(screen.getByRole('button', { name: 'Create project' }));

    const name = screen.getByLabelText(/^Name/);
    expect(name.getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByText('Enter a project name.')).toBeTruthy();
    expect(screen.getByText('Enter a full http:// or https:// address.')).toBeTruthy();
    expect(document.activeElement).toBe(name);
    expect(api.requests).toHaveLength(0);
  });

  it('rejects a technology that is too long', async () => {
    useApi([]);
    renderPage(NewProjectPage, { pathname: '/projects/new' });
    await userEvent.type(screen.getByLabelText(/^Name/), 'Alpha');
    await userEvent.type(screen.getByLabelText('Tech stack'), `React, ${'x'.repeat(51)}`);
    await userEvent.click(screen.getByRole('button', { name: 'Create project' }));
    expect(screen.getByLabelText('Tech stack').getAttribute('aria-invalid')).toBe('true');
    expect(requestsTo('POST', '/projects')).toHaveLength(0);
  });

  it('suggests the technologies of the other projects, archived ones too, and creates the project with a chosen one', async () => {
    useApi([makeProject({ techStack: ['Javelin'] }), makeProject({ status: 'archived', techStack: ['Javalin'] })]);
    renderPage(NewProjectPage, { pathname: '/projects/new' });
    await userEvent.type(screen.getByLabelText(/^Name/), 'Alpha');
    expect(api.requests).toHaveLength(0);

    await userEvent.type(screen.getByLabelText('Tech stack'), 'Jav');
    await screen.findByRole('option', { name: 'Javelin' });
    expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual([
      'Javelin',
      'Javalin',
      'JavaScript',
      'Java',
    ]);
    await userEvent.click(screen.getByRole('option', { name: 'JavaScript' }));
    await userEvent.click(screen.getByRole('button', { name: 'Create project' }));

    await waitFor(() => expect(router.push).toHaveBeenCalledOnce());
    expect(requestsTo('POST', '/projects')[0].body.techStack).toEqual(['JavaScript']);
  });

  it('suggests the built-in technologies when the projects cannot be loaded', async () => {
    useApi([]);
    api.failNext('GET', /^\/projects$/, { status: 500, code: 'INTERNAL_ERROR' });
    renderPage(NewProjectPage, { pathname: '/projects/new' });
    await userEvent.type(screen.getByLabelText('Tech stack'), 'Jav');
    expect(requestsTo('GET', '/projects')).toHaveLength(1);
    expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual(['JavaScript', 'Java']);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('creates the project with normalized values and opens it', async () => {
    useApi([]);
    renderPage(NewProjectPage, { pathname: '/projects/new' });

    await userEvent.type(screen.getByLabelText(/^Name/), '  DevPilot  ');
    await userEvent.type(screen.getByLabelText('Tech stack'), 'Next.js,  Node.js , ');
    await userEvent.type(screen.getByLabelText('Repository URL'), 'https://github.com/example/devpilot');
    await userEvent.click(screen.getByRole('button', { name: 'Create project' }));

    await waitFor(() => expect(router.push).toHaveBeenCalledOnce());
    const [created] = api.projects;
    expect(requestsTo('POST', '/projects')[0].body).toEqual({
      name: 'DevPilot',
      description: null,
      techStack: ['Next.js', 'Node.js'],
      repositoryUrl: 'https://github.com/example/devpilot',
      localPath: null,
      instructions: null,
    });
    expect(router.push).toHaveBeenCalledWith({ pathname: '/projects/[projectId]', query: { projectId: created.id } });
    expect(await screen.findByText('Project created')).toBeTruthy();
  });

  it('marks the local folder when the API cannot use it', async () => {
    useApi([]);
    api.failNext('POST', /^\/projects$/, { status: 422, code: 'INVALID_PROJECT_PATH' });
    renderPage(NewProjectPage, { pathname: '/projects/new' });
    await userEvent.type(screen.getByLabelText(/^Name/), 'Alpha');
    await userEvent.type(screen.getByLabelText('Local folder'), '/work/alpha');
    await userEvent.click(screen.getByRole('button', { name: 'Create project' }));

    expect(await screen.findByText('This folder cannot be used. Choose a Git project inside an allowed folder.')).toBeTruthy();
    expect(screen.getByLabelText('Local folder').getAttribute('aria-invalid')).toBe('true');
    expect(requestsTo('POST', '/projects')[0].body.localPath).toBe('/work/alpha');
    expect(router.push).not.toHaveBeenCalled();
  });

  it('marks the fields the API rejected', async () => {
    useApi([]);
    api.failNext('POST', /^\/projects$/, {
      status: 400,
      code: 'VALIDATION_ERROR',
      details: [{ field: 'repositoryUrl', code: 'too_big', message: 'server text' }],
    });
    renderPage(NewProjectPage, { pathname: '/projects/new' });
    await userEvent.type(screen.getByLabelText(/^Name/), 'Alpha');
    await userEvent.click(screen.getByRole('button', { name: 'Create project' }));

    expect(await screen.findByText('Use at most 2,048 characters.')).toBeTruthy();
    expect(screen.getByLabelText('Repository URL').getAttribute('aria-invalid')).toBe('true');
    expect(router.push).not.toHaveBeenCalled();
  });

  it('shows any other failure with its request ID and keeps the values', async () => {
    useApi([]);
    api.failNext('POST', /^\/projects$/, { status: 500, code: 'INTERNAL_ERROR' });
    renderPage(NewProjectPage, { pathname: '/projects/new' });
    await userEvent.type(screen.getByLabelText(/^Name/), 'Alpha');
    await userEvent.click(screen.getByRole('button', { name: 'Create project' }));

    const alert = await screen.findByRole('alert');
    expect(within(alert).getByRole('heading', { name: 'The project was not saved' })).toBeTruthy();
    expect(alert.textContent).toContain('req_fake');
    expect(screen.getByLabelText(/^Name/).value).toBe('Alpha');
  });
});

describe('Project overview', () => {
  it('shows the project details and its sections', async () => {
    const project = makeProject({
      name: 'DevPilot',
      description: 'Personal AI workspace',
      techStack: ['Next.js'],
      repositoryUrl: 'https://github.com/example/devpilot',
      localPath: '/work/devpilot',
      instructions: 'Use pnpm.\nKeep the MVP boundary.',
    });
    useApi([project]);
    renderPage(ProjectOverviewPage, { pathname: '/projects/[projectId]', query: { projectId: project.id } });

    expect(await screen.findByRole('heading', { level: 1, name: 'DevPilot' })).toBeTruthy();
    expect(screen.getByText('Personal AI workspace')).toBeTruthy();
    expect(screen.getByText('/work/devpilot')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'https://github.com/example/devpilot' }).getAttribute('rel')).toBe(
      'noopener noreferrer',
    );
    expect(screen.getByText(/Keep the MVP boundary/)).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Edit project' }).getAttribute('href')).toBe(`/projects/${project.id}/settings`);
    const tabs = screen.getByRole('navigation', { name: 'Project sections' });
    expect(within(tabs).getByRole('link', { name: 'Overview' }).getAttribute('aria-current')).toBe('page');
    expect(within(tabs).getByRole('link', { name: 'Tasks' }).getAttribute('href')).toBe(`/projects/${project.id}/tasks`);
  });

  it('restores an archived project after confirmation', async () => {
    const project = makeProject({ name: 'Old', status: 'archived' });
    useApi([project]);
    renderPage(ProjectOverviewPage, { pathname: '/projects/[projectId]', query: { projectId: project.id } });

    const notice = await screen.findByRole('region', { name: 'Archived project' });
    expect(screen.queryByRole('link', { name: 'Edit project' })).toBeNull();
    await userEvent.click(within(notice).getByRole('button', { name: 'Restore project' }));

    const dialog = screen.getByRole('dialog', { name: 'Restore “Old”?' });
    expect(requestsTo('POST', `/projects/${project.id}/restore`)).toHaveLength(0);
    await userEvent.click(within(dialog).getByRole('button', { name: 'Restore' }));

    await waitFor(() => expect(screen.queryByRole('region', { name: 'Archived project' })).toBeNull());
    expect(requestsTo('POST', `/projects/${project.id}/restore`)).toHaveLength(1);
    expect(screen.getByText('Project restored')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Edit project' })).toBeTruthy();
  });

  it('waits for the router before loading', async () => {
    useApi([]);
    router.isReady = false;
    renderPage(ProjectOverviewPage, { pathname: '/projects/[projectId]', query: { projectId: 'p1' } });
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(api.requests).toHaveLength(0);
    expect(screen.getByRole('status').getAttribute('aria-busy')).toBe('true');
  });

  it('says when the project does not exist and links back to the list', async () => {
    useApi([]);
    renderPage(ProjectOverviewPage, { pathname: '/projects/[projectId]', query: { projectId: 'missing' } });

    expect(await screen.findByRole('heading', { name: 'Project not found' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Back to projects' }).getAttribute('href')).toBe('/projects');
  });

  it('offers to try again after another failure', async () => {
    const project = makeProject({ name: 'Alpha' });
    useApi([project]);
    api.failNext('GET', /^\/projects\/[^/]+$/, { status: 500, code: 'INTERNAL_ERROR' });
    renderPage(ProjectOverviewPage, { pathname: '/projects/[projectId]', query: { projectId: project.id } });

    await userEvent.click(await screen.findByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Alpha' })).toBeTruthy();
  });
});

describe('Project settings', () => {
  it('saves only the changed fields', async () => {
    const project = makeProject({ name: 'Alpha', description: 'Old text', techStack: ['React'] });
    useApi([project]);
    renderPage(ProjectSettingsPage, { pathname: '/projects/[projectId]/settings', query: { projectId: project.id } });

    const save = await screen.findByRole('button', { name: 'Save changes' });
    expect(save.disabled).toBe(true);
    expect(screen.getByRole('button', { name: 'Remove React' })).toBeTruthy();

    const description = screen.getByLabelText('Description');
    await userEvent.clear(description);
    await userEvent.type(description, 'New text');
    await userEvent.click(save);

    await waitFor(() => expect(requestsTo('PATCH', `/projects/${project.id}`)).toHaveLength(1));
    expect(requestsTo('PATCH', `/projects/${project.id}`)[0].body).toEqual({ description: 'New text' });
    expect(await screen.findByText('Changes saved')).toBeTruthy();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Save changes' }).disabled).toBe(true));
    expect(screen.getByLabelText('Description').value).toBe('New text');
  });

  it('saves the tech stack without a removed technology', async () => {
    const project = makeProject({ name: 'Alpha', techStack: ['React', 'Zod'] });
    useApi([project]);
    renderPage(ProjectSettingsPage, { pathname: '/projects/[projectId]/settings', query: { projectId: project.id } });

    await userEvent.click(await screen.findByRole('button', { name: 'Remove React' }));
    await userEvent.type(screen.getByLabelText('Tech stack'), 'Vite');
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByText('Changes saved')).toBeTruthy();
    expect(requestsTo('PATCH', `/projects/${project.id}`)[0].body).toEqual({ techStack: ['Zod', 'Vite'] });
    expect(await screen.findByRole('button', { name: 'Remove Vite' })).toBeTruthy();
  });

  it('does not send a change that is only whitespace', async () => {
    const project = makeProject({ name: 'Alpha' });
    useApi([project]);
    renderPage(ProjectSettingsPage, { pathname: '/projects/[projectId]/settings', query: { projectId: project.id } });

    await userEvent.type(await screen.findByLabelText(/^Name/), '  ');
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByText('No changes to save')).toBeTruthy();
    expect(requestsTo('PATCH', `/projects/${project.id}`)).toHaveLength(0);
  });

  it('archives the project after confirmation and makes the form read-only', async () => {
    const project = makeProject({ name: 'Alpha' });
    useApi([project]);
    renderPage(ProjectSettingsPage, { pathname: '/projects/[projectId]/settings', query: { projectId: project.id } });

    await userEvent.click(await screen.findByRole('button', { name: 'Archive project' }));
    const dialog = screen.getByRole('dialog', { name: 'Archive “Alpha”?' });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(requestsTo('POST', `/projects/${project.id}/archive`)).toHaveLength(0);

    await userEvent.click(screen.getByRole('button', { name: 'Archive project' }));
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Archive' }));

    expect(await screen.findByText('Project archived')).toBeTruthy();
    expect(requestsTo('POST', `/projects/${project.id}/archive`)).toHaveLength(1);
    expect(screen.getByLabelText(/^Name/).disabled).toBe(true);
    expect(screen.getByRole('button', { name: 'Save changes' }).disabled).toBe(true);
    expect(screen.getByRole('button', { name: 'Restore project' })).toBeTruthy();
  });

  it('refreshes when the project was archived elsewhere', async () => {
    const project = makeProject({ name: 'Alpha' });
    useApi([project]);
    renderPage(ProjectSettingsPage, { pathname: '/projects/[projectId]/settings', query: { projectId: project.id } });
    await userEvent.click(await screen.findByRole('button', { name: 'Archive project' }));

    // Someone else archives it meanwhile.
    Object.assign(api.projects[0], { status: 'archived', archivedAt: project.updatedAt });
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Archive' }));

    expect(await screen.findByText(ERROR_CODE_MESSAGES.ALREADY_ARCHIVED)).toBeTruthy();
    expect(await screen.findByRole('button', { name: 'Restore project' })).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('keeps another failure inside the dialog', async () => {
    const project = makeProject({ name: 'Alpha' });
    useApi([project]);
    api.failNext('POST', /\/archive$/, { status: 500, code: 'INTERNAL_ERROR' });
    renderPage(ProjectSettingsPage, { pathname: '/projects/[projectId]/settings', query: { projectId: project.id } });

    await userEvent.click(await screen.findByRole('button', { name: 'Archive project' }));
    const dialog = screen.getByRole('dialog');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Archive' }));

    const alert = await within(dialog).findByRole('alert');
    expect(alert.textContent).toContain(ERROR_CODE_MESSAGES.INTERNAL_ERROR);
    expect(alert.textContent).toContain('req_fake');
  });
});
