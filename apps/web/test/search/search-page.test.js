// @vitest-environment jsdom
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { RouterContext } from 'next/dist/shared/lib/router-context.shared-runtime.js';

import { createFakeSearchApi, makeResult } from './fake-search-api.js';

const router = vi.hoisted(() => ({
  pathname: '/search',
  query: {},
  asPath: '/search',
  isReady: true,
  push: null,
  replace: null,
  prefetch: null,
}));
vi.mock('next/router', () => ({ useRouter: () => router }));

const { default: SearchPage } = await import('../../src/pages/search.js');

let api;

function useApi(results) {
  api = createFakeSearchApi(results);
  vi.stubGlobal('fetch', api.fetch);
  return api;
}

function renderPage(query = {}) {
  router.query = query;
  const tree = () => (
    <RouterContext.Provider value={router}>
      <SearchPage />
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

const SHALLOW = { shallow: true, scroll: false };
const RESULTS = [
  makeResult({ type: 'ai-tools', title: 'Agent CLI' }),
  makeResult({ type: 'knowledge', title: 'Agent handbook', excerpt: 'How agents are configured.' }),
  makeResult({ type: 'tasks', title: 'Review agent prompts' }),
  makeResult({ type: 'ai-models', title: 'Agent model' }),
];

beforeEach(() => {
  router.isReady = true;
  router.push = vi.fn(async () => true);
  router.replace = vi.fn(async () => true);
  router.prefetch = vi.fn(async () => undefined);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Search page', () => {
  it('asks for a search without sending a request', async () => {
    useApi(RESULTS);
    renderPage();
    expect(screen.getByRole('heading', { level: 1, name: 'Search' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Search your workspace' })).toBeTruthy();

    renderPage({ q: 'a' });
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(api.requests).toHaveLength(0);
  });

  it('shows every result grouped by type, each linking to its page', async () => {
    useApi(RESULTS);
    api.hold();
    renderPage({ q: 'agent' });
    expect(screen.getByRole('status').getAttribute('aria-busy')).toBe('true');
    act(() => api.release());

    expect(await screen.findByText('4 results for “agent”')).toBeTruthy();
    const headings = screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent);
    expect(headings).toEqual(['Tasks', 'Knowledge documents', 'AI tools', 'AI models']);

    const tasks = screen.getByRole('region', { name: 'Tasks' });
    const task = within(tasks).getByRole('link', { name: 'Review agent prompts' });
    expect(task.getAttribute('href')).toBe(`/tasks?taskId=${RESULTS[2].id}`);
    const knowledge = screen.getByRole('region', { name: 'Knowledge documents' });
    expect(within(knowledge).getByRole('link', { name: 'Agent handbook' }).getAttribute('href')).toBe(
      `/knowledge/${RESULTS[1].id}`,
    );
    expect(within(knowledge).getByText('How agents are configured.')).toBeTruthy();
    expect(within(screen.getByRole('region', { name: 'AI tools' })).getByRole('link').getAttribute('href')).toBe(
      `/tools?toolId=${RESULTS[0].id}`,
    );

    expect(api.requests[0].query).toEqual({ q: 'agent', page: '1' });
  });

  it('waits for the router before searching', async () => {
    useApi(RESULTS);
    router.isReady = false;
    const view = renderPage({ q: 'agent' });
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(api.requests).toHaveLength(0);

    router.isReady = true;
    view.navigate({ q: 'agent' });
    expect(await screen.findByText('4 results for “agent”')).toBeTruthy();
  });

  it('filters by type through the URL and sends that type', async () => {
    useApi(RESULTS);
    const view = renderPage({ q: 'agent', page: '2' });
    expect(await screen.findByRole('heading', { name: 'This page is empty' })).toBeTruthy();

    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Type' }), 'knowledge');
    expect(router.push).toHaveBeenLastCalledWith(
      { pathname: '/search', query: { q: 'agent', type: 'knowledge' } },
      undefined,
      SHALLOW,
    );

    view.navigate({ q: 'agent', type: 'knowledge' });
    expect(await screen.findByText('1 result for “agent”')).toBeTruthy();
    expect(api.requests.at(-1).query).toEqual({ q: 'agent', types: 'knowledge', page: '1' });
  });

  it('changes the search after typing, replacing the history entry', async () => {
    useApi(RESULTS);
    renderPage({ q: 'agent', type: 'tasks' });
    await screen.findByText(/result for/);
    const box = screen.getByRole('searchbox', { name: 'Search' });
    expect(box.value).toBe('agent');

    await userEvent.clear(box);
    await userEvent.type(box, 'handbook{Enter}');
    expect(router.replace).toHaveBeenLastCalledWith(
      { pathname: '/search', query: { q: 'handbook', type: 'tasks' } },
      undefined,
      SHALLOW,
    );
  });

  it('says when nothing matches, and offers every type when filtered', async () => {
    useApi(RESULTS);
    renderPage({ q: 'handbook', type: 'tasks' });
    expect(await screen.findByRole('heading', { name: 'Nothing matches “handbook”' })).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Search all types' }));
    expect(router.push).toHaveBeenLastCalledWith({ pathname: '/search', query: { q: 'handbook' } }, undefined, SHALLOW);
  });

  it('pages through many results', async () => {
    useApi(Array.from({ length: 45 }, (_, index) => makeResult({ type: 'tasks', title: `Deploy ${index}` })));
    renderPage({ q: 'deploy', page: '2' });
    expect(await screen.findByText('Page 2 of 3')).toBeTruthy();
    expect(screen.getAllByRole('link')).toHaveLength(20);

    await userEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(router.push).toHaveBeenLastCalledWith(
      { pathname: '/search', query: { q: 'deploy', page: '3' } },
      undefined,
      SHALLOW,
    );
  });

  it('shows an error with a retry', async () => {
    useApi(RESULTS);
    api.failNext({ status: 500, code: 'INTERNAL_ERROR' });
    renderPage({ q: 'agent' });
    expect(await screen.findByRole('heading', { name: 'Search failed' })).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('4 results for “agent”')).toBeTruthy();
  });

  it('has its breadcrumb', async () => {
    const { breadcrumbsFor } = await import('../../src/navigation/navigation.js');
    expect(breadcrumbsFor('/search')).toEqual([{ label: 'Search', href: { pathname: '/search', query: {} } }]);
  });
});

describe('Search page waiting', () => {
  it('does not render results before the router is ready', async () => {
    useApi(RESULTS);
    router.isReady = false;
    renderPage({ q: 'agent' });
    await waitFor(() => expect(screen.queryByRole('status')).toBeNull());
  });
});
