// An in-memory stand-in for the AI Providers and AI Models endpoints
// (contract §8.4, §8.5) behind a fake `fetch`. Responses use the real
// envelopes, so page tests run through the real API client and the shared
// response schemas. Like the API, setting a preferred model clears the
// previous one, and an unknown provider is `404 PROVIDER_NOT_FOUND`.
import {
  createAiModelInputSchema,
  createAiProviderInputSchema,
  listAiModelsQuerySchema,
  listAiProvidersQuerySchema,
  updateAiModelInputSchema,
  updateAiProviderInputSchema,
} from '@devpilot/contracts';
import { vi } from 'vitest';

const PREFIX = '/api/v1';

function json(status, body) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

function errorBody(code, details) {
  return { error: { code, message: `${code} (server text)`, requestId: 'req_fake', ...(details ? { details } : {}) } };
}

let clock = Date.parse('2026-12-02T10:00:00.000Z');
const nextTimestamp = () => new Date((clock += 60_000)).toISOString();
let lastId = 0;

function nextId() {
  lastId += 1;
  return `00000000-0000-4000-8000-${String(lastId).padStart(12, '0')}`;
}

/** An AI Provider DTO with defaults; `overrides` win. */
export function makeAiProvider(overrides = {}) {
  const createdAt = nextTimestamp();
  return { id: nextId(), name: 'Provider', websiteUrl: null, notes: null, createdAt, updatedAt: createdAt, ...overrides };
}

/** An AI Model DTO with defaults; `overrides` win (`providerId` should be given). */
export function makeAiModel(overrides = {}) {
  const createdAt = nextTimestamp();
  return {
    id: nextId(),
    providerId: null,
    name: 'Model',
    modelKey: null,
    description: null,
    capabilities: [],
    contextWindow: null,
    inputPricePerMillion: null,
    outputPricePerMillion: null,
    currency: 'USD',
    notes: null,
    isPreferred: false,
    createdAt,
    updatedAt: createdAt,
    ...overrides,
  };
}

const compare = (sortBy, a, b) => (a[sortBy] < b[sortBy] ? -1 : a[sortBy] > b[sortBy] ? 1 : 0);

function page(items, { page: number, pageSize }) {
  const totalItems = items.length;
  return json(200, {
    data: items.slice((number - 1) * pageSize, number * pageSize),
    meta: { page: number, pageSize, totalItems, totalPages: totalItems === 0 ? 0 : Math.ceil(totalItems / pageSize) },
  });
}

/**
 * `createFakeAiCatalogApi({ providers, models })` returns
 * `{ fetch, providers, models, requests, failNext, hold, release }`.
 * - `requests`: every request, `[{ method, path, query, body }]` in order.
 * - `failNext(method, pathPattern, { status, code, details })`: the next
 *   matching request answers with that error envelope instead.
 * - `hold()`: requests wait until `release()` (to see loading states).
 */
export function createFakeAiCatalogApi({ providers: initialProviders = [], models: initialModels = [] } = {}) {
  const providers = initialProviders.map((provider) => ({ ...provider }));
  const models = initialModels.map((model) => ({ ...model }));
  const requests = [];
  const failures = [];
  let held = null;

  function validationError(zodError) {
    const details = zodError.issues.map((issue) => ({
      ...(issue.path.length > 0 ? { field: issue.path.join('.') } : {}),
      code: issue.code,
      message: issue.message,
    }));
    return json(400, errorBody('VALIDATION_ERROR', details));
  }

  const hasProvider = (id) => providers.some((provider) => provider.id === id);

  /** The single-preferred rule (contract §7.5). */
  function clearPreferred(exceptId) {
    for (const model of models) {
      if (model.id !== exceptId && model.isPreferred) Object.assign(model, { isPreferred: false, updatedAt: nextTimestamp() });
    }
  }

  function handleProviders(method, path, query, body) {
    if (path === '/ai-providers' && method === 'GET') {
      const parsed = listAiProvidersQuerySchema.safeParse(query);
      if (!parsed.success) return validationError(parsed.error);
      const { q, sortBy, sortOrder } = parsed.data;
      const matching = providers
        .filter((provider) => !q || provider.name.toLowerCase().includes(q.toLowerCase()))
        .toSorted((a, b) => (sortOrder === 'asc' ? 1 : -1) * compare(sortBy, a, b));
      return page(matching, parsed.data);
    }
    if (path === '/ai-providers' && method === 'POST') {
      const parsed = createAiProviderInputSchema.safeParse(body);
      if (!parsed.success) return validationError(parsed.error);
      const provider = makeAiProvider(parsed.data);
      providers.push(provider);
      return json(201, { data: provider });
    }
    const match = path.match(/^\/ai-providers\/([^/]+)$/);
    const provider = match && providers.find((item) => item.id === decodeURIComponent(match[1]));
    if (!provider) return json(404, errorBody('PROVIDER_NOT_FOUND'));
    if (method === 'PATCH') {
      const parsed = updateAiProviderInputSchema.safeParse(body);
      if (!parsed.success) return validationError(parsed.error);
      Object.assign(provider, parsed.data, { updatedAt: nextTimestamp() });
      return json(200, { data: provider });
    }
    return json(404, errorBody('RESOURCE_NOT_FOUND'));
  }

  function handleModels(method, path, query, body) {
    if (path === '/ai-models' && method === 'GET') {
      const parsed = listAiModelsQuerySchema.safeParse(query);
      if (!parsed.success) return validationError(parsed.error);
      const { q, providerId, isPreferred, sortBy, sortOrder } = parsed.data;
      const needle = q?.toLowerCase();
      const matching = models
        .filter((model) => providerId === undefined || model.providerId === providerId)
        .filter((model) => isPreferred === undefined || model.isPreferred === isPreferred)
        .filter(
          (model) =>
            !needle ||
            `${model.name} ${model.modelKey ?? ''} ${model.description ?? ''}`.toLowerCase().includes(needle),
        )
        .toSorted((a, b) => (sortOrder === 'asc' ? 1 : -1) * compare(sortBy, a, b));
      return page(matching, parsed.data);
    }
    if (path === '/ai-models' && method === 'POST') {
      const parsed = createAiModelInputSchema.safeParse(body);
      if (!parsed.success) return validationError(parsed.error);
      if (!hasProvider(parsed.data.providerId)) return json(404, errorBody('PROVIDER_NOT_FOUND'));
      const model = makeAiModel(parsed.data);
      if (model.isPreferred) clearPreferred(model.id);
      models.push(model);
      return json(201, { data: model });
    }
    const match = path.match(/^\/ai-models\/([^/]+)$/);
    const model = match && models.find((item) => item.id === decodeURIComponent(match[1]));
    if (!model) return json(404, errorBody('RESOURCE_NOT_FOUND'));
    if (method === 'GET') return json(200, { data: model });
    if (method === 'PATCH') {
      const parsed = updateAiModelInputSchema.safeParse(body);
      if (!parsed.success) return validationError(parsed.error);
      if (parsed.data.providerId !== undefined && !hasProvider(parsed.data.providerId)) {
        return json(404, errorBody('PROVIDER_NOT_FOUND'));
      }
      if (parsed.data.isPreferred) clearPreferred(model.id);
      Object.assign(model, parsed.data, { updatedAt: nextTimestamp() });
      return json(200, { data: model });
    }
    return json(404, errorBody('RESOURCE_NOT_FOUND'));
  }

  const fetch = vi.fn(async (url, init = {}) => {
    const { pathname, searchParams } = new URL(url);
    const method = init.method ?? 'GET';
    const path = pathname.slice(PREFIX.length);
    const query = Object.fromEntries(searchParams);
    const body = init.body === undefined ? undefined : JSON.parse(init.body);
    requests.push({ method, path, query, body });

    if (held) await held.promise;
    if (init.signal?.aborted) throw new DOMException('aborted', 'AbortError');

    const index = failures.findIndex((failure) => failure.method === method && failure.pathPattern.test(path));
    if (index !== -1) {
      const [{ status, code, details }] = failures.splice(index, 1);
      return json(status, errorBody(code, details));
    }
    return path.startsWith('/ai-providers')
      ? handleProviders(method, path, query, body)
      : handleModels(method, path, query, body);
  });

  return {
    fetch,
    providers,
    models,
    requests,
    failNext(method, pathPattern, error) {
      failures.push({ method, pathPattern, ...error });
    },
    hold() {
      let release;
      const promise = new Promise((resolve) => {
        release = resolve;
      });
      held = { promise, release };
    },
    release() {
      held?.release();
      held = null;
    },
  };
}
