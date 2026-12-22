// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { RouterContext } from 'next/dist/shared/lib/router-context.shared-runtime.js';

import { ERROR_CODE_MESSAGES } from '../../src/api/error-messages.js';
import { ToastProvider } from '../../src/components/toast/toast-provider.js';

import { createFakeAiCatalogApi, makeAiModel, makeAiProvider } from './fake-ai-catalog-api.js';

const router = vi.hoisted(() => ({
  pathname: '/models',
  query: {},
  asPath: '/models',
  isReady: true,
  push: null,
  replace: null,
}));
vi.mock('next/router', () => ({ useRouter: () => router }));

const { default: ModelsPage } = await import('../../src/pages/models.js');

let api;

function useApi(data) {
  api = createFakeAiCatalogApi(data);
  vi.stubGlobal('fetch', api.fetch);
  return api;
}

function renderPage(query = {}) {
  router.query = query;
  return render(
    <RouterContext.Provider value={router}>
      <ToastProvider>
        <ModelsPage />
      </ToastProvider>
    </RouterContext.Provider>,
  );
}

const requestsTo = (method, path) => api.requests.filter((r) => r.method === method && r.path === path);
const rowOf = (name) => screen.getByRole('button', { name }).closest('tr');
const groupNames = () =>
  screen.getAllByRole('heading', { level: 3 }).map((heading) => heading.textContent);
const SHALLOW = { shallow: true, scroll: false };

beforeEach(() => {
  router.isReady = true;
  router.push = vi.fn(async () => true);
  router.replace = vi.fn(async () => true);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function catalog() {
  const openai = makeAiProvider({ name: 'OpenAI', websiteUrl: 'https://openai.com' });
  const anthropic = makeAiProvider({ name: 'Anthropic', notes: 'Main provider.' });
  const known = makeAiModel({
    providerId: openai.id,
    name: 'Priced',
    modelKey: 'priced-1',
    capabilities: ['coding', 'reasoning'],
    contextWindow: 128000,
    inputPricePerMillion: 2.5,
    outputPricePerMillion: 0,
  });
  const unknown = makeAiModel({ providerId: anthropic.id, name: 'Unpriced', isPreferred: true });
  return { openai, anthropic, known, unknown };
}

describe('AI Models page', () => {
  it('lists providers and the models grouped by provider, with unknown values as unknown', async () => {
    const { openai, anthropic, known, unknown } = catalog();
    useApi({ providers: [openai, anthropic], models: [known, unknown] });
    api.hold();
    renderPage();
    expect(screen.getAllByRole('status')).toHaveLength(2);
    act(() => api.release());

    const providers = await screen.findByRole('table', { name: 'AI providers' });
    expect(within(providers).getAllByRole('rowheader').map((cell) => cell.textContent)).toEqual(['Anthropic', 'OpenAI']);
    expect(within(providers).getByText('Main provider.')).toBeTruthy();
    expect(within(providers).getByRole('link', { name: 'openai.com (opens in a new tab)' })).toBeTruthy();

    await screen.findByRole('table', { name: 'Models of OpenAI' });
    expect(groupNames()).toEqual(['Anthropic', 'OpenAI']);

    const priced = rowOf('Priced');
    expect(within(priced).getByText('priced-1')).toBeTruthy();
    expect(within(priced).getByText('coding')).toBeTruthy();
    expect(within(priced).getByText('128,000 tokens')).toBeTruthy();
    expect(within(priced).getByText('$2.50')).toBeTruthy();
    // A known zero price is $0.00; only null is unknown.
    expect(within(priced).getByText('$0.00')).toBeTruthy();
    expect(within(priced).queryByText('unknown')).toBeNull();

    const unpriced = rowOf('Unpriced');
    expect(within(unpriced).getAllByText('unknown')).toHaveLength(3);
    expect(within(unpriced).queryByText(/\$0/)).toBeNull();
    expect(within(unpriced).getByText('Preferred')).toBeTruthy();

    expect(requestsTo('GET', '/ai-providers')[0].query).toEqual({ page: '1', pageSize: '100', sortBy: 'name', sortOrder: 'asc' });
    expect(requestsTo('GET', '/ai-models')[0].query).toEqual({ page: '1', pageSize: '20', sortBy: 'updatedAt', sortOrder: 'desc' });
  });

  it('lists, names and offers every provider when there are more than 100 (#120)', async () => {
    const providers = Array.from({ length: 201 }, (_, index) =>
      makeAiProvider({ name: `Provider ${String(index + 1).padStart(3, '0')}` }),
    );
    const names = providers.map((provider) => provider.name);
    const last = providers.at(-1);
    useApi({ providers, models: [makeAiModel({ providerId: last.id, name: 'Of the last' })] });
    renderPage();

    const table = await screen.findByRole('table', { name: 'AI providers' });
    expect([...table.querySelectorAll('tbody th')].map((cell) => cell.textContent)).toEqual(names);
    expect(await screen.findByRole('table', { name: 'Models of Provider 201' })).toBeTruthy();
    expect(screen.queryByText('Unknown provider')).toBeNull();
    expect(requestsTo('GET', '/ai-providers').map((request) => request.query.page)).toEqual(['1', '2', '3']);

    const optionsOf = (select) => [...select.options].map((option) => option.textContent);
    expect(optionsOf(screen.getByLabelText('Provider'))).toEqual(expect.arrayContaining(names));

    fireEvent.click(screen.getByRole('button', { name: 'New model' }));
    const field = within(screen.getByRole('dialog', { name: 'New model' })).getByLabelText(/Provider/);
    expect(optionsOf(field)).toEqual(expect.arrayContaining(names));
    fireEvent.change(field, { target: { value: last.id } });
    expect(field.value).toBe(last.id);
  });

  it('lists a provider once when one added meanwhile shifts it to the next page', async () => {
    const providers = Array.from({ length: 101 }, (_, index) =>
      makeAiProvider({ name: `Provider ${String(index + 1).padStart(3, '0')}` }),
    );
    useApi({ providers });
    vi.stubGlobal('fetch', async (url, init) => {
      const response = await api.fetch(url, init);
      if (new URL(url).pathname.endsWith('/ai-providers') && api.providers.length === 101) {
        api.providers.push(makeAiProvider({ name: 'Added meanwhile' }));
      }
      return response;
    });
    renderPage();

    const table = await screen.findByRole('table', { name: 'AI providers' });
    expect([...table.querySelectorAll('tbody th')].map((cell) => cell.textContent)).toEqual(
      providers.map((provider) => provider.name),
    );
  });

  it('never presents the catalog as connected or live', async () => {
    const { openai, known } = catalog();
    useApi({ providers: [openai], models: [known] });
    renderPage();
    await screen.findByRole('table', { name: 'Models of OpenAI' });
    expect(screen.getByText(/DevPilot does not connect to them/)).toBeTruthy();
    expect(screen.getByText(/not live data/)).toBeTruthy();
    for (const table of screen.getAllByRole('table')) {
      expect(table.textContent).not.toMatch(/connected|online|live|verified|sync/i);
    }
    await userEvent.click(screen.getByRole('button', { name: 'New model' }));
    const panel = screen.getByRole('dialog', { name: 'New model' });
    expect(within(panel).queryByLabelText(/api key|token$|secret|password/i)).toBeNull();
  });

  it('starts with an empty catalog: add a provider first, then a model', async () => {
    useApi();
    renderPage();
    await screen.findByRole('heading', { name: 'No providers yet' });
    expect(screen.getByText('Add a provider first: every model belongs to one.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'New model' })).toBeNull();

    await userEvent.click(screen.getByRole('button', { name: 'Add provider' }));
    const panel = screen.getByRole('dialog', { name: 'New provider' });
    await userEvent.click(within(panel).getByRole('button', { name: 'Add provider' }));
    expect(within(panel).getByText('Enter a provider name.')).toBeTruthy();
    expect(requestsTo('POST', '/ai-providers')).toHaveLength(0);

    await userEvent.type(within(panel).getByLabelText(/Name/), 'Acme AI');
    await userEvent.type(within(panel).getByLabelText('Website'), 'https://acme.example');
    await userEvent.click(within(panel).getByRole('button', { name: 'Add provider' }));

    expect(await screen.findByText('Provider added')).toBeTruthy();
    expect(requestsTo('POST', '/ai-providers')[0].body).toEqual({ name: 'Acme AI', websiteUrl: 'https://acme.example', notes: null });
    await screen.findByRole('table', { name: 'AI providers' });
    await userEvent.click(screen.getByRole('button', { name: 'Add model' }));
    expect(screen.getByRole('dialog', { name: 'New model' })).toBeTruthy();
  });

  it('adds a model with an unknown input price and makes it preferred, clearing the previous one', async () => {
    const { openai, anthropic, unknown } = catalog();
    useApi({ providers: [openai, anthropic], models: [unknown] });
    renderPage();
    await screen.findByRole('table', { name: 'Models of Anthropic' });

    await userEvent.click(screen.getByRole('button', { name: 'New model' }));
    const panel = screen.getByRole('dialog', { name: 'New model' });
    await userEvent.click(within(panel).getByRole('button', { name: 'Add model' }));
    expect(within(panel).getByText('Choose a provider.')).toBeTruthy();
    expect(document.activeElement).toBe(within(panel).getByLabelText(/Provider/));

    await userEvent.selectOptions(within(panel).getByLabelText(/Provider/), 'OpenAI');
    await userEvent.type(within(panel).getByLabelText(/Name/), 'New one');
    await userEvent.type(within(panel).getByLabelText('Capabilities'), 'coding, vision');
    await userEvent.type(within(panel).getByLabelText('Context window'), '200000');
    await userEvent.type(within(panel).getByLabelText('Output price'), '1.2.3');
    expect(within(panel).getByLabelText('Currency').value).toBe('USD');
    await userEvent.click(within(panel).getByRole('button', { name: 'Add model' }));
    expect(within(panel).getByText(/Enter a price of 0 or more/)).toBeTruthy();

    const output = within(panel).getByLabelText('Output price');
    await userEvent.clear(output);
    await userEvent.type(output, '8');
    await userEvent.click(within(panel).getByRole('checkbox', { name: 'Preferred model' }));
    await userEvent.click(within(panel).getByRole('button', { name: 'Add model' }));

    expect(await screen.findByText('Model added')).toBeTruthy();
    expect(requestsTo('POST', '/ai-models')[0].body).toEqual({
      providerId: openai.id,
      name: 'New one',
      modelKey: null,
      description: null,
      capabilities: ['coding', 'vision'],
      contextWindow: 200000,
      inputPricePerMillion: null,
      outputPricePerMillion: 8,
      currency: 'USD',
      notes: null,
      isPreferred: true,
    });
    await screen.findByRole('table', { name: 'Models of OpenAI' });
    expect(within(rowOf('New one')).getByText('Preferred')).toBeTruthy();
    expect(within(rowOf('New one')).getByText('unknown')).toBeTruthy();
    expect(within(rowOf('Unpriced')).queryByText('Preferred')).toBeNull();
  });

  it('shows a missing provider on the Provider field', async () => {
    const { openai } = catalog();
    useApi({ providers: [openai] });
    renderPage();
    await screen.findByRole('table', { name: 'AI providers' });
    await userEvent.click(screen.getByRole('button', { name: 'Add model' }));
    const panel = screen.getByRole('dialog', { name: 'New model' });
    await userEvent.selectOptions(within(panel).getByLabelText(/Provider/), 'OpenAI');
    await userEvent.type(within(panel).getByLabelText(/Name/), 'X');
    api.failNext('POST', /^\/ai-models$/, { status: 404, code: 'PROVIDER_NOT_FOUND' });
    await userEvent.click(within(panel).getByRole('button', { name: 'Add model' }));

    const field = within(panel).getByLabelText(/Provider/);
    await waitFor(() => expect(field.getAttribute('aria-invalid')).toBe('true'));
    expect(within(panel).getByText(ERROR_CODE_MESSAGES.PROVIDER_NOT_FOUND)).toBeTruthy();
    expect(document.activeElement).toBe(field);
  });

  it('keeps other save failures in the panel with the request ID', async () => {
    const { openai, known } = catalog();
    useApi({ providers: [openai], models: [known] });
    renderPage();
    await userEvent.click(await screen.findByRole('button', { name: 'Priced' }));
    const panel = screen.getByRole('dialog', { name: 'Edit model' });
    await userEvent.type(within(panel).getByLabelText('Notes'), 'n');
    api.failNext('PATCH', /^\/ai-models\//, { status: 422, code: 'INVALID_MODEL_METADATA' });
    await userEvent.click(within(panel).getByRole('button', { name: 'Save changes' }));
    const alert = await within(panel).findByRole('alert');
    expect(alert.textContent).toContain(ERROR_CODE_MESSAGES.INVALID_MODEL_METADATA);
    expect(alert.textContent).toContain('req_fake');
  });

  it('edits a model, clearing a price back to unknown, and sends only the changed fields', async () => {
    const { openai, known } = catalog();
    useApi({ providers: [openai], models: [known] });
    renderPage();
    await userEvent.click(await screen.findByRole('button', { name: 'Priced' }));
    const panel = screen.getByRole('dialog', { name: 'Edit model' });
    expect(within(panel).getByRole('button', { name: 'Save changes' }).disabled).toBe(true);
    expect(within(panel).getByLabelText('Input price').value).toBe('2.5');

    await userEvent.clear(within(panel).getByLabelText('Input price'));
    await userEvent.click(within(panel).getByRole('button', { name: 'Save changes' }));

    expect(await screen.findByText('Model saved')).toBeTruthy();
    expect(requestsTo('PATCH', `/ai-models/${known.id}`)[0].body).toEqual({ inputPricePerMillion: null });
    await waitFor(() => expect(within(rowOf('Priced')).getByText('unknown')).toBeTruthy());
  });

  it('edits a provider and shows the new name in the groups', async () => {
    const { openai, known } = catalog();
    useApi({ providers: [openai], models: [known] });
    renderPage();
    await screen.findByRole('table', { name: 'Models of OpenAI' });
    await userEvent.click(within(screen.getByRole('table', { name: 'AI providers' })).getByRole('button', { name: 'OpenAI' }));
    const panel = screen.getByRole('dialog', { name: 'Edit provider' });
    const name = within(panel).getByLabelText(/Name/);
    await userEvent.clear(name);
    await userEvent.type(name, 'OpenAI Inc.');
    await userEvent.click(within(panel).getByRole('button', { name: 'Save changes' }));

    expect(await screen.findByText('Provider saved')).toBeTruthy();
    expect(requestsTo('PATCH', `/ai-providers/${openai.id}`)[0].body).toEqual({ name: 'OpenAI Inc.' });
    expect(await screen.findByRole('table', { name: 'Models of OpenAI Inc.' })).toBeTruthy();
  });

  it('switches the preferred model in place and clears it', async () => {
    const { openai, anthropic, known, unknown } = catalog();
    useApi({ providers: [openai, anthropic], models: [known, unknown] });
    renderPage();
    await screen.findByRole('table', { name: 'Models of OpenAI' });

    await userEvent.click(screen.getByRole('button', { name: 'Make preferred: “Priced”' }));
    expect(await screen.findByText('Preferred model set')).toBeTruthy();
    expect(requestsTo('PATCH', `/ai-models/${known.id}`)[0].body).toEqual({ isPreferred: true });
    await waitFor(() => expect(within(rowOf('Priced')).getByText('Preferred')).toBeTruthy());
    expect(within(rowOf('Unpriced')).queryByText('Preferred')).toBeNull();

    await userEvent.click(screen.getByRole('button', { name: 'Clear preferred: “Priced”' }));
    expect(await screen.findByText('Preferred model cleared')).toBeTruthy();
    expect(requestsTo('PATCH', `/ai-models/${known.id}`)[1].body).toEqual({ isPreferred: false });
    await waitFor(() => expect(within(rowOf('Priced')).queryByText('Preferred')).toBeNull());
  });

  it('keeps the preferred model when the change fails and says why', async () => {
    const { openai, known } = catalog();
    useApi({ providers: [openai], models: [known] });
    renderPage();
    await screen.findByRole('table', { name: 'Models of OpenAI' });
    api.failNext('PATCH', /^\/ai-models\//, { status: 500, code: 'INTERNAL_ERROR' });
    await userEvent.click(screen.getByRole('button', { name: 'Make preferred: “Priced”' }));
    expect(await screen.findByText('“Priced” was not made preferred')).toBeTruthy();
    expect(within(rowOf('Priced')).queryByText('Preferred')).toBeNull();
  });

  it('loads the list the URL describes, puts filter changes in the URL and clears them', async () => {
    const { openai, anthropic, known, unknown } = catalog();
    useApi({ providers: [openai, anthropic], models: [known, unknown] });
    renderPage({ providerId: anthropic.id, isPreferred: 'true' });

    await screen.findByRole('table', { name: 'Models of Anthropic' });
    expect(screen.queryByRole('table', { name: 'Models of OpenAI' })).toBeNull();
    expect(requestsTo('GET', '/ai-models')[0].query).toMatchObject({ providerId: anthropic.id, isPreferred: 'true' });
    await waitFor(() => expect(screen.getByLabelText('Provider').value).toBe(anthropic.id));
    expect(screen.getByLabelText('Preferred').value).toBe('true');

    await userEvent.selectOptions(screen.getByLabelText('Preferred'), 'Not preferred');
    expect(router.push).toHaveBeenLastCalledWith(
      { pathname: '/models', query: { providerId: anthropic.id, isPreferred: 'false' } },
      undefined,
      SHALLOW,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(router.push).toHaveBeenLastCalledWith({ pathname: '/models', query: {} }, undefined, SHALLOW);

    await userEvent.type(screen.getByLabelText('Search models'), 'gpt{Enter}');
    expect(router.replace).toHaveBeenLastCalledWith(
      { pathname: '/models', query: { providerId: anthropic.id, isPreferred: 'true', q: 'gpt' } },
      undefined,
      SHALLOW,
    );
  });

  it('shows load errors with Try again for each section', async () => {
    useApi();
    api.failNext('GET', /^\/ai-providers$/, { status: 500, code: 'INTERNAL_ERROR' });
    api.failNext('GET', /^\/ai-models$/, { status: 500, code: 'INTERNAL_ERROR' });
    renderPage();
    const alerts = await screen.findAllByRole('alert');
    expect(alerts.map((alert) => within(alert).getByRole('heading').textContent)).toEqual([
      'Could not load providers',
      'Could not load models',
    ]);
    await userEvent.click(within(alerts[1]).getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('No models yet')).toBeTruthy();
  });
});
