// @vitest-environment jsdom
// The list pages open the record a search result links to (G-21):
// `/tasks?taskId=…`, `/tools?toolId=…`, `/models?modelId=…`.
import { render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { RouterContext } from 'next/dist/shared/lib/router-context.shared-runtime.js';

import { ToastProvider } from '../../src/components/toast/toast-provider.js';
import { createFakeAiCatalogApi, makeAiModel, makeAiProvider } from '../ai-models/fake-ai-catalog-api.js';
import { createFakeAiToolsApi, makeAiTool } from '../ai-tools/fake-ai-tools-api.js';
import { makeProject } from '../projects/fake-projects-api.js';
import { createFakeTasksApi, makeTask } from '../tasks/fake-tasks-api.js';

const router = vi.hoisted(() => ({
  pathname: '/',
  query: {},
  asPath: '/',
  isReady: true,
  push: null,
  replace: null,
}));
vi.mock('next/router', () => ({ useRouter: () => router }));

const { default: TasksPage } = await import('../../src/pages/tasks.js');
const { default: ProjectTasksPage } = await import('../../src/pages/projects/[projectId]/tasks.js');
const { default: ToolsPage } = await import('../../src/pages/tools.js');
const { default: ModelsPage } = await import('../../src/pages/models.js');

let api;
const MISSING_ID = '00000000-0000-4000-8000-999999999999';
const SHALLOW = { shallow: true, scroll: false };

function useApi(fake) {
  api = fake;
  vi.stubGlobal('fetch', api.fetch);
}

function renderPage(Page, { pathname, query }) {
  router.pathname = pathname;
  router.query = query;
  return render(
    <RouterContext.Provider value={router}>
      <ToastProvider>
        <Page />
      </ToastProvider>
    </RouterContext.Provider>,
  );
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

describe('Linked records', () => {
  it('opens the linked task in its edit panel and removes the link from the URL, keeping the list state', async () => {
    const task = makeTask({ title: 'Linked task' });
    useApi(createFakeTasksApi({ projects: [], tasks: [task] }));
    renderPage(TasksPage, { pathname: '/tasks', query: { taskId: task.id, status: 'todo' } });

    const panel = await screen.findByRole('dialog', { name: 'Edit task' });
    expect(within(panel).getByLabelText(/Title/).value).toBe('Linked task');
    expect(requestsTo('GET', `/tasks/${task.id}`)).toHaveLength(1);
    expect(router.replace).toHaveBeenCalledWith({ pathname: '/tasks', query: { status: 'todo' } }, undefined, SHALLOW);
  });

  it('opens a linked task on a project tab, keeping the project in the URL', async () => {
    const project = makeProject({ name: 'Alpha' });
    const task = makeTask({ title: 'Project task', projectId: project.id });
    useApi(createFakeTasksApi({ projects: [project], tasks: [task] }));
    const pathname = '/projects/[projectId]/tasks';
    renderPage(ProjectTasksPage, { pathname, query: { projectId: project.id, taskId: task.id } });

    expect(await screen.findByRole('dialog', { name: 'Edit task' })).toBeTruthy();
    expect(router.replace).toHaveBeenCalledWith({ pathname, query: { projectId: project.id } }, undefined, SHALLOW);
  });

  it('opens the linked tool', async () => {
    const tool = makeAiTool({ name: 'Linked tool' });
    useApi(createFakeAiToolsApi([tool]));
    renderPage(ToolsPage, { pathname: '/tools', query: { toolId: tool.id } });

    const panel = await screen.findByRole('dialog', { name: 'Edit tool' });
    expect(within(panel).getByLabelText(/Name/).value).toBe('Linked tool');
    expect(router.replace).toHaveBeenCalledWith({ pathname: '/tools', query: {} }, undefined, SHALLOW);
  });

  it('opens the linked model', async () => {
    const provider = makeAiProvider({ name: 'Anthropic' });
    const model = makeAiModel({ providerId: provider.id, name: 'Linked model' });
    useApi(createFakeAiCatalogApi({ providers: [provider], models: [model] }));
    renderPage(ModelsPage, { pathname: '/models', query: { modelId: model.id } });

    const panel = await screen.findByRole('dialog', { name: 'Edit model' });
    expect(within(panel).getByLabelText(/Name/).value).toBe('Linked model');
    expect(router.replace).toHaveBeenCalledWith({ pathname: '/models', query: {} }, undefined, SHALLOW);
  });

  it('says when the linked record cannot be opened, and still shows the list', async () => {
    useApi(createFakeAiToolsApi([makeAiTool({ name: 'Other tool' })]));
    renderPage(ToolsPage, { pathname: '/tools', query: { toolId: MISSING_ID } });

    expect(await screen.findByText('The tool could not be opened')).toBeTruthy();
    expect(await screen.findByRole('button', { name: 'Other tool' })).toBeTruthy();
    expect(screen.queryByRole('dialog', { name: 'Edit tool' })).toBeNull();
    expect(router.replace).toHaveBeenCalledWith({ pathname: '/tools', query: {} }, undefined, SHALLOW);
  });

  it('waits for the router, and does nothing without a link', async () => {
    const tool = makeAiTool({ name: 'Linked tool' });
    useApi(createFakeAiToolsApi([tool]));
    router.isReady = false;
    const waiting = renderPage(ToolsPage, { pathname: '/tools', query: { toolId: tool.id } });
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(requestsTo('GET', `/ai-tools/${tool.id}`)).toHaveLength(0);
    waiting.unmount();

    router.isReady = true;
    renderPage(ToolsPage, { pathname: '/tools', query: {} });
    await screen.findAllByRole('button', { name: 'Linked tool' });
    await waitFor(() => expect(requestsTo('GET', `/ai-tools/${tool.id}`)).toHaveLength(0));
    expect(router.replace).not.toHaveBeenCalled();
  });
});
