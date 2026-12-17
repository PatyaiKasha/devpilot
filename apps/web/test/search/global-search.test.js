// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { RouterContext } from 'next/dist/shared/lib/router-context.shared-runtime.js';

import { GlobalSearch, isSearchShortcut } from '../../src/features/search/components/global-search.js';

import { createFakeSearchApi, makeResult } from './fake-search-api.js';

const router = vi.hoisted(() => ({
  pathname: '/',
  query: {},
  asPath: '/',
  isReady: true,
  push: null,
  replace: null,
  prefetch: null,
}));
vi.mock('next/router', () => ({ useRouter: () => router }));

let api;

function useApi(results) {
  api = createFakeSearchApi(results);
  vi.stubGlobal('fetch', api.fetch);
  return api;
}

function renderSearch() {
  return render(
    <RouterContext.Provider value={router}>
      <GlobalSearch />
      <input aria-label="Other field" />
    </RouterContext.Provider>,
  );
}

const searchRequests = () => api.requests.filter((request) => request.path === '/search');
const dialog = () => screen.queryByRole('dialog', { name: 'Search' });
const combobox = () => screen.getByRole('combobox');

async function openAndType(text) {
  await userEvent.click(screen.getByRole('button', { name: /Search/ }));
  await userEvent.type(combobox(), text);
}

const RESULTS = [
  makeResult({ type: 'knowledge', title: 'Agent handbook', excerpt: 'How agents are configured.' }),
  makeResult({ type: 'projects', title: 'Agent platform' }),
  makeResult({ type: 'agent-profiles', title: 'Agent reviewer' }),
  makeResult({ type: 'tasks', title: 'Unrelated' }),
];

beforeEach(() => {
  router.push = vi.fn(async () => true);
  router.replace = vi.fn(async () => true);
  router.prefetch = vi.fn(async () => undefined);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Global search', () => {
  it('opens from the Topbar button with the search box focused, and closes on Escape', async () => {
    useApi(RESULTS);
    renderSearch();
    expect(dialog()).toBeNull();

    const trigger = screen.getByRole('button', { name: /Search/ });
    expect(trigger.getAttribute('aria-keyshortcuts')).toBe('Control+K Meta+K /');
    await userEvent.click(trigger);
    expect(dialog()).toBeTruthy();
    expect(document.activeElement).toBe(combobox());
    expect(screen.getByRole('status').textContent).toBe('Type at least 2 characters to search.');

    await userEvent.keyboard('{Escape}');
    // jsdom does not map Escape to `cancel`: fire it as the browser would.
    if (dialog()) fireEvent(dialog().closest('dialog'), new Event('cancel', { cancelable: true }));
    await waitFor(() => expect(dialog()).toBeNull());
  });

  it('opens with Ctrl+K, Cmd+K and `/`, but `/` types in a text field', async () => {
    useApi(RESULTS);
    renderSearch();

    await userEvent.keyboard('{Control>}k{/Control}');
    expect(dialog()).toBeTruthy();
    fireEvent(dialog().closest('dialog'), new Event('cancel', { cancelable: true }));
    await waitFor(() => expect(dialog()).toBeNull());

    await userEvent.keyboard('{Meta>}k{/Meta}');
    expect(dialog()).toBeTruthy();
    fireEvent(dialog().closest('dialog'), new Event('cancel', { cancelable: true }));
    await waitFor(() => expect(dialog()).toBeNull());

    await userEvent.click(screen.getByRole('textbox', { name: 'Other field' }));
    await userEvent.keyboard('/');
    expect(dialog()).toBeNull();
    expect(screen.getByRole('textbox', { name: 'Other field' }).value).toBe('/');

    act(() => screen.getByRole('textbox', { name: 'Other field' }).blur());
    await userEvent.keyboard('/');
    expect(dialog()).toBeTruthy();
  });

  it('knows its shortcuts', () => {
    const field = document.createElement('textarea');
    expect(isSearchShortcut({ key: 'k', ctrlKey: true, target: field })).toBe(true);
    expect(isSearchShortcut({ key: 'K', metaKey: true, target: field })).toBe(true);
    expect(isSearchShortcut({ key: 'k', ctrlKey: true, shiftKey: true, target: field })).toBe(false);
    expect(isSearchShortcut({ key: 'k', ctrlKey: true, altKey: true, target: field })).toBe(false);
    expect(isSearchShortcut({ key: '/', target: document.body })).toBe(true);
    expect(isSearchShortcut({ key: '/', target: field })).toBe(false);
    expect(isSearchShortcut({ key: '/', target: document.body, defaultPrevented: true })).toBe(false);
    expect(isSearchShortcut({ key: 'k', target: document.body })).toBe(false);
  });

  it('does not search below 2 characters, then shows the results grouped by type', async () => {
    useApi(RESULTS);
    renderSearch();
    await openAndType('a');
    await new Promise((resolve) => setTimeout(resolve, 400));
    expect(searchRequests()).toHaveLength(0);

    await userEvent.type(combobox(), 'gent');
    const listbox = screen.getByRole('listbox', { name: 'Search results' });
    await waitFor(() => expect(within(listbox).getAllByRole('option')).toHaveLength(3));
    // One request for the settled text, not one per keystroke.
    expect(searchRequests().map((request) => request.query)).toEqual([{ q: 'agent', page: '1', pageSize: '20' }]);

    const groups = within(listbox).getAllByRole('group');
    const groupLabel = (group) => document.getElementById(group.getAttribute('aria-labelledby')).textContent;
    const optionTexts = (group) => within(group).getAllByRole('option').map((option) => option.textContent);
    expect(groups.map((group) => [groupLabel(group), optionTexts(group)])).toEqual([
      ['Projects', ['Agent platform']],
      ['Knowledge documents', ['Agent handbookHow agents are configured.']],
      ['Agent profiles', ['Agent reviewer']],
    ]);
    expect(screen.getByRole('status').textContent).toBe('3 results.');
    expect(combobox().getAttribute('aria-expanded')).toBe('true');
  });

  it('opens a result chosen with the arrow keys and Enter, and closes', async () => {
    useApi(RESULTS);
    renderSearch();
    await openAndType('agent');
    await waitFor(() => expect(screen.getAllByRole('option')).toHaveLength(3));

    await userEvent.keyboard('{ArrowDown}{ArrowDown}');
    const active = screen.getAllByRole('option')[1];
    expect(active.getAttribute('aria-selected')).toBe('true');
    expect(combobox().getAttribute('aria-activedescendant')).toBe(active.id);

    await userEvent.keyboard('{Enter}');
    expect(router.push).toHaveBeenCalledWith(RESULTS[0].url);
    expect(RESULTS[0].url).toBe(`/knowledge/${RESULTS[0].id}`);
    await waitFor(() => expect(dialog()).toBeNull());
  });

  it('opens a result with a click', async () => {
    useApi(RESULTS);
    renderSearch();
    await openAndType('reviewer');
    const option = await screen.findByRole('option', { name: /Agent reviewer/ });
    await userEvent.click(option);
    expect(router.push).toHaveBeenCalledWith(RESULTS[2].url);
    await waitFor(() => expect(dialog()).toBeNull());
  });

  it('goes to the search page on Enter without a chosen result, and links to every result', async () => {
    useApi(RESULTS);
    renderSearch();
    await openAndType('  agent ');
    await waitFor(() => expect(screen.getAllByRole('option')).toHaveLength(3));
    const all = screen.getByRole('link', { name: 'See all results for “agent”' });
    expect(all.getAttribute('href')).toBe('/search?q=agent');

    await userEvent.keyboard('{Enter}');
    expect(router.push).toHaveBeenCalledWith({ pathname: '/search', query: { q: 'agent' } });
  });

  it('says when nothing matches and when there are more results than shown', async () => {
    const many = Array.from({ length: 25 }, (_, index) => makeResult({ type: 'tasks', title: `Deploy ${index}` }));
    useApi(many);
    renderSearch();
    await openAndType('zzz');
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe('Nothing matches “zzz”.'));
    expect(screen.queryByRole('option')).toBeNull();

    await userEvent.clear(combobox());
    await userEvent.type(combobox(), 'deploy');
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe('Showing 20 of 25 results.'));
  });

  it('shows a loading state, then an error with a retry', async () => {
    useApi(RESULTS);
    renderSearch();
    api.failNext({ status: 500, code: 'INTERNAL_ERROR' });
    await openAndType('agent');
    expect(await screen.findByRole('heading', { name: 'Search failed' })).toBeTruthy();

    api.hold();
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(screen.getByRole('status').textContent).toBe('Searching…');
    act(() => api.release());
    await waitFor(() => expect(screen.getAllByRole('option')).toHaveLength(3));
  });
});
