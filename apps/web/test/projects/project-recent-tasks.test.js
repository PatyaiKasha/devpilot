// @vitest-environment jsdom
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { RouterContext } from 'next/dist/shared/lib/router-context.shared-runtime.js';

import { ToastProvider } from '../../src/components/toast/toast-provider.js';
import { createFakeTasksApi, makeTask } from '../tasks/fake-tasks-api.js';

import { makeProject } from './fake-projects-api.js';

const router = vi.hoisted(() => ({
  pathname: '/projects/[projectId]',
  query: {},
  asPath: '/projects',
  isReady: true,
}));
vi.mock('next/router', () => ({ useRouter: () => router }));

const { default: ProjectOverviewPage } = await import('../../src/pages/projects/[projectId]/index.js');

let api;

function renderProject(project, tasks) {
  api = createFakeTasksApi({ projects: [project], tasks });
  vi.stubGlobal('fetch', api.fetch);
  router.query = { projectId: project.id };
  return render(
    <RouterContext.Provider value={router}>
      <ToastProvider>
        <ProjectOverviewPage />
      </ToastProvider>
    </RouterContext.Provider>,
  );
}

const recentTasks = () => screen.findByRole('region', { name: 'Recent tasks' });

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Project overview: recent tasks', () => {
  it('lists the project’s five most recently updated tasks, archived and other projects’ tasks left out', async () => {
    const project = makeProject({ name: 'Alpha' });
    const tasks = Array.from({ length: 6 }, (_, index) => makeTask({ projectId: project.id, title: `Task ${index + 1}` }));
    tasks.push(makeTask({ projectId: project.id, title: 'Archived', archivedAt: '2026-12-10T10:00:00.000Z' }));
    tasks.push(makeTask({ title: 'Elsewhere' }));
    renderProject(project, tasks);

    const region = await recentTasks();
    const list = await within(region).findByRole('list', { name: 'Recent tasks' });
    expect(within(list).getAllByRole('link').map((link) => link.textContent)).toEqual([
      'Task 6',
      'Task 5',
      'Task 4',
      'Task 3',
      'Task 2',
    ]);
    expect(within(region).getByRole('link', { name: 'All tasks' }).getAttribute('href')).toBe(
      `/projects/${project.id}/tasks`,
    );
    expect(api.requests.find((r) => r.path === '/tasks').query).toEqual({
      projectId: project.id,
      sortBy: 'updatedAt',
      sortOrder: 'desc',
      page: '1',
      pageSize: '5',
    });
  });

  it('says so when the project has no task', async () => {
    renderProject(makeProject(), []);
    expect(await within(await recentTasks()).findByText('No tasks in this project yet.')).toBeTruthy();
  });

  it('shows a failed load with a retry', async () => {
    const project = makeProject();
    renderProject(project, [makeTask({ projectId: project.id, title: 'Back again' })]);
    api.failNext('GET', /^\/tasks$/, { status: 500, code: 'INTERNAL_ERROR' });

    const alert = await within(await recentTasks()).findByRole('alert');
    await userEvent.click(within(alert).getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('link', { name: 'Back again' })).toBeTruthy();
  });
});
