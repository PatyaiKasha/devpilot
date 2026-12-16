// @vitest-environment jsdom
import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { RouterContext } from 'next/dist/shared/lib/router-context.shared-runtime.js';

import { ERROR_CODE_MESSAGES } from '../../src/api/error-messages.js';
import { makeProject } from '../projects/fake-projects-api.js';
import { makeTask } from '../tasks/fake-tasks-api.js';

import { createFakeOverviewApi } from './fake-overview-api.js';

const router = vi.hoisted(() => ({ pathname: '/', query: {}, asPath: '/', isReady: true }));
vi.mock('next/router', () => ({ useRouter: () => router }));

const { default: OverviewPage } = await import('../../src/pages/index.js');

let api;

function useApi(data) {
  api = createFakeOverviewApi(data);
  vi.stubGlobal('fetch', api.fetch);
  return api;
}

function renderOverview() {
  return render(
    <RouterContext.Provider value={router}>
      <OverviewPage />
    </RouterContext.Provider>,
  );
}

const hrefOf = (element) => element.getAttribute('href');
const section = (name) => screen.getByRole('region', { name });

beforeEach(() => {
  router.pathname = '/';
  router.query = {};
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Overview', () => {
  it('shows a loading state, then the metrics from persisted data, archived records left out', async () => {
    const alpha = makeProject({ name: 'Alpha' });
    useApi({
      projects: [alpha, makeProject({ name: 'Beta' }), makeProject({ name: 'Gone', status: 'archived' })],
      tasks: [
        makeTask({ projectId: alpha.id, status: 'todo' }),
        makeTask({ status: 'in_progress' }),
        makeTask({ status: 'in_review' }),
        makeTask({ status: 'done' }),
        makeTask({ status: 'done' }),
        makeTask({ status: 'cancelled' }),
        makeTask({ status: 'todo', archivedAt: '2026-12-03T10:00:00.000Z' }),
        makeTask({ status: 'done', archivedAt: '2026-12-03T10:00:00.000Z' }),
      ],
    });
    api.hold();
    renderOverview();

    expect(screen.getByRole('status').getAttribute('aria-busy')).toBe('true');
    act(() => api.release());

    const metrics = await screen.findByRole('list', { name: 'Metrics' });
    const metric = (name) => within(metrics).getByRole('link', { name });
    expect(hrefOf(metric('Active projects: 2'))).toBe('/projects');
    expect(hrefOf(metric('Open tasks: 3'))).toBe('/tasks');
    expect(hrefOf(metric('Completed tasks: 2'))).toBe('/tasks?status=done');
    expect(api.requests.filter((r) => r.path === '/overview')).toHaveLength(1);
  });

  it('lists every status in contract order, zero counts included, each linking to its filtered list', async () => {
    useApi({ projects: [makeProject()], tasks: [makeTask({ status: 'in_review' }), makeTask({ status: 'in_review' })] });
    renderOverview();

    const statuses = await screen.findByRole('list', { name: 'Tasks by status' });
    const links = within(statuses).getAllByRole('link');
    expect(links.map((link) => link.getAttribute('aria-label'))).toEqual([
      'To do: 0',
      'In progress: 0',
      'In review: 2',
      'Done: 0',
      'Cancelled: 0',
    ]);
    expect(links.map(hrefOf)).toEqual([
      '/tasks?status=todo',
      '/tasks?status=in_progress',
      '/tasks?status=in_review',
      '/tasks?status=done',
      '/tasks?status=cancelled',
    ]);
  });

  it('orders My Focus by G-02 and names each task’s project', async () => {
    const alpha = makeProject({ name: 'Alpha' });
    useApi({
      today: '2026-12-16',
      projects: [alpha],
      tasks: [
        makeTask({ title: 'Low, no date', priority: 'low' }),
        makeTask({ title: 'Urgent, due later', priority: 'urgent', dueDate: '2026-12-30', projectId: alpha.id }),
        makeTask({ title: 'Overdue, low', priority: 'low', dueDate: '2026-12-01', status: 'in_progress' }),
        makeTask({ title: 'Finished', priority: 'urgent', status: 'done' }),
        makeTask({ title: 'Dropped', priority: 'urgent', status: 'cancelled' }),
      ],
    });
    renderOverview();

    const focus = await screen.findByRole('list', { name: 'My Focus' });
    const items = within(focus).getAllByRole('listitem');
    expect(items.map((item) => within(item).getByRole('link').textContent)).toEqual([
      'Overdue, low',
      'Urgent, due later',
      'Low, no date',
    ]);
    expect(within(items[0]).getByText(/Overdue ·/)).toBeTruthy();
    expect(hrefOf(within(items[0]).getByRole('link'))).toBe('/tasks?projectId=null');
    expect(await within(items[1]).findByText('Alpha')).toBeTruthy();
    expect(hrefOf(within(items[1]).getByRole('link'))).toBe(`/projects/${alpha.id}/tasks`);
    expect(within(items[2]).getByText('No project')).toBeTruthy();
  });

  it('shows the recently updated active projects and tasks, newest first', async () => {
    const old = makeProject({ name: 'Old' });
    const fresh = makeProject({ name: 'Fresh' });
    useApi({
      projects: [old, fresh, makeProject({ name: 'Archived', status: 'archived' })],
      tasks: [makeTask({ title: 'First' }), makeTask({ title: 'Second', status: 'done' })],
    });
    renderOverview();

    const projects = await screen.findByRole('list', { name: 'Recent projects' });
    const projectLinks = within(projects).getAllByRole('link');
    expect(projectLinks.map((link) => link.textContent)).toEqual(['Fresh', 'Old']);
    expect(hrefOf(projectLinks[0])).toBe(`/projects/${fresh.id}`);

    const tasks = within(section('Recent tasks')).getByRole('list', { name: 'Recent tasks' });
    expect(within(tasks).getAllByRole('link').map((link) => link.textContent)).toEqual(['Second', 'First']);
  });

  it('shows empty sections when there are projects but no open task', async () => {
    useApi({ projects: [makeProject({ name: 'Alpha' })], tasks: [makeTask({ status: 'done' })] });
    renderOverview();

    expect(await screen.findByText('No open tasks. Nice work.')).toBeTruthy();
    expect(within(section('Recent tasks')).getByRole('list', { name: 'Recent tasks' })).toBeTruthy();
  });

  it('guides a new user to the first project when there is nothing yet', async () => {
    useApi({ projects: [makeProject({ status: 'archived' })], tasks: [] });
    renderOverview();

    expect(await screen.findByRole('heading', { level: 2, name: 'Start with your first project' })).toBeTruthy();
    expect(hrefOf(screen.getByRole('link', { name: 'Create a project' }))).toBe('/projects/new');
    expect(hrefOf(screen.getByRole('link', { name: 'Add a task' }))).toBe('/tasks');
    expect(screen.queryByRole('list', { name: 'Metrics' })).toBeNull();
    // The project names are not needed: no request beyond the Overview.
    expect(api.requests.map((r) => r.path)).toEqual(['/overview']);
  });

  it('shows no AI sessions, tokens, costs or agent activity', async () => {
    useApi({ projects: [makeProject()], tasks: [makeTask()] });
    renderOverview();
    await screen.findByRole('list', { name: 'Metrics' });
    expect(document.body.textContent).not.toMatch(/session|token|cost|agent/i);
  });

  it('shows an error with a retry that loads the Overview again', async () => {
    useApi({ projects: [makeProject()], tasks: [] });
    api.failNext('GET', /^\/overview$/, { status: 500, code: 'INTERNAL_ERROR' });
    renderOverview();

    const alert = await screen.findByRole('alert');
    expect(within(alert).getByRole('heading', { name: 'Could not load the overview' })).toBeTruthy();
    expect(within(alert).getByText(ERROR_CODE_MESSAGES.INTERNAL_ERROR)).toBeTruthy();

    await userEvent.click(within(alert).getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('list', { name: 'Metrics' })).toBeTruthy();
    expect(api.requests.filter((r) => r.path === '/overview')).toHaveLength(2);
  });
});
