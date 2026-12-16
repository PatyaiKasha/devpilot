// @vitest-environment jsdom
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { RouterContext } from 'next/dist/shared/lib/router-context.shared-runtime.js';

import { ERROR_CODE_MESSAGES } from '../../src/api/error-messages.js';
import { ToastProvider } from '../../src/components/toast/toast-provider.js';

import { createFakeAiToolsApi, makeAiTool } from './fake-ai-tools-api.js';

const router = vi.hoisted(() => ({
  pathname: '/tools',
  query: {},
  asPath: '/tools',
  isReady: true,
  push: null,
  replace: null,
}));
vi.mock('next/router', () => ({ useRouter: () => router }));

const { default: ToolsPage } = await import('../../src/pages/tools.js');

let api;

function useApi(tools) {
  api = createFakeAiToolsApi(tools);
  vi.stubGlobal('fetch', api.fetch);
  return api;
}

function renderPage(query = {}) {
  router.query = query;
  const tree = () => (
    <RouterContext.Provider value={router}>
      <ToastProvider>
        <ToolsPage />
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
const rowOf = (name) => screen.getByRole('button', { name }).closest('tr');
const names = (table) =>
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

describe('AI Tools page', () => {
  it('shows a loading state, then every tool with its category, website and state', async () => {
    useApi([
      makeAiTool({ name: 'Cursor', category: 'ide', websiteUrl: 'https://cursor.com', description: 'Editor.' }),
      makeAiTool({ name: 'Old CLI', category: 'terminal', isEnabled: false }),
    ]);
    api.hold();
    renderPage();

    expect(screen.getByRole('status').getAttribute('aria-busy')).toBe('true');
    act(() => api.release());

    const table = await screen.findByRole('table', { name: 'AI tools' });
    expect(names(table)).toEqual(['Old CLI', 'Cursor']);
    const cursor = rowOf('Cursor');
    expect(within(cursor).getByText('IDE')).toBeTruthy();
    expect(within(cursor).getByText('Editor.')).toBeTruthy();
    expect(within(cursor).getByText('Enabled')).toBeTruthy();
    const link = within(cursor).getByRole('link', { name: 'cursor.com (opens in a new tab)' });
    expect(link.getAttribute('href')).toBe('https://cursor.com');
    expect(link.getAttribute('rel')).toBe('noopener noreferrer');
    expect(within(rowOf('Old CLI')).getByText('Disabled')).toBeTruthy();
    expect(within(rowOf('Old CLI')).getByText('Terminal')).toBeTruthy();

    expect(requestsTo('GET', '/ai-tools')[0].query).toEqual({
      page: '1',
      pageSize: '20',
      sortBy: 'updatedAt',
      sortOrder: 'desc',
    });
  });

  it('never presents a tool as connected or live', async () => {
    useApi([makeAiTool({ name: 'Cursor', websiteUrl: 'https://cursor.com' })]);
    renderPage();
    await screen.findByRole('table');
    expect(screen.getByText(/does not connect to them/)).toBeTruthy();
    const text = screen.getByRole('table').textContent;
    expect(text).not.toMatch(/connected|online|live|sync/i);

    await userEvent.click(screen.getByRole('button', { name: 'Cursor' }));
    const panel = screen.getByRole('dialog', { name: 'Edit tool' });
    expect(within(panel).getByText(/DevPilot does not connect to the tool/)).toBeTruthy();
    // No secrets in the registry (contract §7.3).
    expect(within(panel).queryByLabelText(/key|token|secret|password/i)).toBeNull();
  });

  it('waits for the router before loading', async () => {
    useApi();
    router.isReady = false;
    renderPage();
    await Promise.resolve();
    expect(api.requests).toHaveLength(0);
  });

  it('loads the list the URL describes and shows it in the controls', async () => {
    useApi([
      makeAiTool({ name: 'Figma', category: 'design', isEnabled: false }),
      makeAiTool({ name: 'Cursor', category: 'ide' }),
    ]);
    renderPage({ category: 'design', isEnabled: 'false', sortBy: 'name', sortOrder: 'asc', q: 'fig' });

    expect(names(await screen.findByRole('table'))).toEqual(['Figma']);
    expect(requestsTo('GET', '/ai-tools')[0].query).toMatchObject({
      category: 'design',
      isEnabled: 'false',
      sortBy: 'name',
      sortOrder: 'asc',
      q: 'fig',
    });
    expect(screen.getByLabelText('Category').value).toBe('design');
    expect(screen.getByLabelText('State').value).toBe('false');
    expect(screen.getByLabelText('Sort by').value).toBe('name:asc');
    expect(screen.getByLabelText('Search tools').value).toBe('fig');
  });

  it('puts filters in the URL, starting at page 1, and clears them', async () => {
    useApi([makeAiTool({ name: 'Cursor', category: 'ide' })]);
    const view = renderPage({ page: '2' });
    await screen.findByRole('heading', { name: 'This page is empty' });

    await userEvent.selectOptions(screen.getByLabelText('Category'), 'ide');
    expect(router.push).toHaveBeenLastCalledWith({ pathname: '/tools', query: { category: 'ide' } }, undefined, SHALLOW);

    view.navigate({ category: 'ide' });
    await screen.findByRole('table');
    await userEvent.selectOptions(screen.getByLabelText('State'), 'Disabled');
    expect(router.push).toHaveBeenLastCalledWith(
      { pathname: '/tools', query: { category: 'ide', isEnabled: 'false' } },
      undefined,
      SHALLOW,
    );

    view.navigate({ category: 'ide', isEnabled: 'false' });
    await screen.findByRole('heading', { name: 'No tools match these filters' });
    await userEvent.click(screen.getAllByRole('button', { name: 'Clear filters' })[0]);
    expect(router.push).toHaveBeenLastCalledWith({ pathname: '/tools', query: {} }, undefined, SHALLOW);
  });

  it('applies the search on Enter, replacing the history entry', async () => {
    useApi();
    renderPage();
    await screen.findByRole('heading', { name: 'No tools yet' });
    await userEvent.type(screen.getByLabelText('Search tools'), 'claude{Enter}');
    expect(router.replace).toHaveBeenLastCalledWith({ pathname: '/tools', query: { q: 'claude' } }, undefined, SHALLOW);
  });

  it('shows the load error with Try again, then the first-use empty state', async () => {
    useApi();
    api.failNext('GET', /^\/ai-tools$/, { status: 500, code: 'INTERNAL_ERROR' });
    renderPage();

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain(ERROR_CODE_MESSAGES.INTERNAL_ERROR);
    expect(alert.textContent).toContain('req_fake');
    await userEvent.click(within(alert).getByRole('button', { name: 'Try again' }));

    expect(await screen.findByRole('heading', { level: 2, name: 'No tools yet' })).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Add tool' }));
    expect(screen.getByRole('dialog', { name: 'New tool' })).toBeTruthy();
  });

  it('adds a tool in the side panel and shows it in the list', async () => {
    useApi();
    renderPage();
    await screen.findByRole('heading', { name: 'No tools yet' });

    await userEvent.click(screen.getByRole('button', { name: 'New tool' }));
    const panel = screen.getByRole('dialog', { name: 'New tool' });
    expect(within(panel).getByRole('checkbox', { name: 'Enabled' }).checked).toBe(true);

    await userEvent.click(within(panel).getByRole('button', { name: 'Add tool' }));
    expect(within(panel).getByText('Enter a tool name.')).toBeTruthy();
    expect(within(panel).getByText('Choose a category.')).toBeTruthy();
    expect(document.activeElement).toBe(within(panel).getByLabelText(/Name/));
    expect(requestsTo('POST', '/ai-tools')).toHaveLength(0);

    await userEvent.type(within(panel).getByLabelText(/Name/), 'Claude Code');
    await userEvent.selectOptions(within(panel).getByLabelText(/Category/), 'Terminal');
    await userEvent.type(within(panel).getByLabelText('Website'), 'ftp://example.com');
    await userEvent.click(within(panel).getByRole('button', { name: 'Add tool' }));
    expect(within(panel).getByText(/starting with http:\/\/ or https:\/\//)).toBeTruthy();

    const website = within(panel).getByLabelText('Website');
    await userEvent.clear(website);
    await userEvent.type(website, 'https://claude.com/claude-code');
    await userEvent.type(within(panel).getByLabelText('Notes'), 'Used for this repo.');
    await userEvent.click(within(panel).getByRole('button', { name: 'Add tool' }));

    expect(await screen.findByText('Tool added')).toBeTruthy();
    expect(requestsTo('POST', '/ai-tools')[0].body).toEqual({
      name: 'Claude Code',
      category: 'terminal',
      websiteUrl: 'https://claude.com/claude-code',
      description: null,
      notes: 'Used for this repo.',
      isEnabled: true,
    });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(names(await screen.findByRole('table'))).toEqual(['Claude Code']);
  });

  it('marks fields from an API validation error and keeps other failures in the panel', async () => {
    useApi();
    renderPage();
    await screen.findByRole('heading', { name: 'No tools yet' });
    await userEvent.click(screen.getByRole('button', { name: 'New tool' }));
    const panel = screen.getByRole('dialog', { name: 'New tool' });
    await userEvent.type(within(panel).getByLabelText(/Name/), 'A');
    await userEvent.selectOptions(within(panel).getByLabelText(/Category/), 'IDE');

    api.failNext('POST', /^\/ai-tools$/, {
      status: 400,
      code: 'VALIDATION_ERROR',
      details: [{ field: 'websiteUrl', code: 'invalid_format', message: 'bad' }],
    });
    await userEvent.click(within(panel).getByRole('button', { name: 'Add tool' }));
    const website = within(panel).getByLabelText('Website');
    await waitFor(() => expect(website.getAttribute('aria-invalid')).toBe('true'));
    expect(document.activeElement).toBe(website);

    api.failNext('POST', /^\/ai-tools$/, { status: 500, code: 'INTERNAL_ERROR' });
    await userEvent.click(within(panel).getByRole('button', { name: 'Add tool' }));
    const alert = await within(panel).findByRole('alert');
    expect(alert.textContent).toContain('The tool was not saved');
    expect(alert.textContent).toContain('req_fake');
    expect(api.tools).toHaveLength(0);
  });

  it('opens a tool to edit it and sends only the changed fields', async () => {
    const tool = makeAiTool({ name: 'Cursor', category: 'ide', websiteUrl: 'https://cursor.com' });
    useApi([tool]);
    renderPage();

    await userEvent.click(await screen.findByRole('button', { name: 'Cursor' }));
    const panel = screen.getByRole('dialog', { name: 'Edit tool' });
    const save = within(panel).getByRole('button', { name: 'Save changes' });
    expect(save.disabled).toBe(true);
    expect(within(panel).getByLabelText(/Category/).value).toBe('ide');
    expect(within(panel).getByLabelText('Website').value).toBe('https://cursor.com');

    await userEvent.selectOptions(within(panel).getByLabelText(/Category/), 'Coding assistant');
    await userEvent.click(within(panel).getByRole('checkbox', { name: 'Enabled' }));
    await userEvent.click(save);

    expect(await screen.findByText('Tool saved')).toBeTruthy();
    expect(requestsTo('PATCH', `/ai-tools/${tool.id}`)[0].body).toEqual({
      category: 'coding_assistant',
      isEnabled: false,
    });
    await waitFor(() => expect(within(rowOf('Cursor')).getByText('Disabled')).toBeTruthy());
    expect(within(rowOf('Cursor')).getByText('Coding assistant')).toBeTruthy();
  });

  it('enables and disables a tool in place', async () => {
    const tool = makeAiTool({ name: 'Cursor' });
    useApi([tool]);
    renderPage();
    await screen.findByRole('table');

    await userEvent.click(screen.getByRole('button', { name: 'Disable “Cursor”' }));
    await waitFor(() => expect(within(rowOf('Cursor')).getByText('Disabled')).toBeTruthy());
    expect(requestsTo('PATCH', `/ai-tools/${tool.id}`)[0].body).toEqual({ isEnabled: false });

    await userEvent.click(screen.getByRole('button', { name: 'Enable “Cursor”' }));
    await waitFor(() => expect(within(rowOf('Cursor')).getByText('Enabled')).toBeTruthy());
    expect(requestsTo('PATCH', `/ai-tools/${tool.id}`)[1].body).toEqual({ isEnabled: true });
    expect(requestsTo('GET', '/ai-tools')).toHaveLength(1);
  });

  it('keeps the old state when the change fails and says why', async () => {
    useApi([makeAiTool({ name: 'Cursor' })]);
    renderPage();
    await screen.findByRole('table');
    api.failNext('PATCH', /^\/ai-tools\//, { status: 404, code: 'RESOURCE_NOT_FOUND' });

    await userEvent.click(screen.getByRole('button', { name: 'Disable “Cursor”' }));
    expect(await screen.findByText('“Cursor” was not disabled')).toBeTruthy();
    expect(within(rowOf('Cursor')).getByText('Enabled')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Disable “Cursor”' }).disabled).toBe(false);
  });
});
