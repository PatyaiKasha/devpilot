// An in-memory stand-in for the AI Tools endpoints (contract §8.3) behind a
// fake `fetch`. Responses use the real envelopes, so page tests run through
// the real API client and the shared response schemas.
import { createAiToolInputSchema, listAiToolsQuerySchema, updateAiToolInputSchema } from '@devpilot/contracts';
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

/** An AI Tool DTO with defaults; `overrides` win. IDs are UUIDs, as the API's. */
export function makeAiTool(overrides = {}) {
  const createdAt = nextTimestamp();
  lastId += 1;
  return {
    id: `00000000-0000-4000-8000-${String(lastId).padStart(12, '0')}`,
    name: 'Tool',
    description: null,
    websiteUrl: null,
    category: 'other',
    notes: null,
    isEnabled: true,
    createdAt,
    updatedAt: createdAt,
    ...overrides,
  };
}

/**
 * `createFakeAiToolsApi(tools)` returns `{ fetch, tools, requests, failNext, hold, release }`.
 * - `requests`: every request, `[{ method, path, query, body }]` in order.
 * - `failNext(method, pathPattern, { status, code, details })`: the next
 *   matching request answers with that error envelope instead.
 * - `hold()`: requests wait until `release()` (to see loading states).
 */
export function createFakeAiToolsApi(initialTools = []) {
  const tools = initialTools.map((tool) => ({ ...tool }));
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

  function list(query) {
    const parsed = listAiToolsQuerySchema.safeParse(query);
    if (!parsed.success) return validationError(parsed.error);
    const { q, category, isEnabled, sortBy, sortOrder, page, pageSize } = parsed.data;
    const needle = q?.toLowerCase();
    const matching = tools
      .filter((tool) => category === undefined || tool.category === category)
      .filter((tool) => isEnabled === undefined || tool.isEnabled === isEnabled)
      .filter((tool) => !needle || `${tool.name} ${tool.description ?? ''}`.toLowerCase().includes(needle))
      .toSorted((a, b) => (sortOrder === 'asc' ? 1 : -1) * (a[sortBy] < b[sortBy] ? -1 : a[sortBy] > b[sortBy] ? 1 : 0));
    const totalItems = matching.length;
    return json(200, {
      data: matching.slice((page - 1) * pageSize, page * pageSize),
      meta: { page, pageSize, totalItems, totalPages: totalItems === 0 ? 0 : Math.ceil(totalItems / pageSize) },
    });
  }

  function handle(method, path, query, body) {
    if (path === '/ai-tools' && method === 'GET') return list(query);
    if (path === '/ai-tools' && method === 'POST') {
      const parsed = createAiToolInputSchema.safeParse(body);
      if (!parsed.success) return validationError(parsed.error);
      const tool = makeAiTool(parsed.data);
      tools.push(tool);
      return json(201, { data: tool });
    }

    const match = path.match(/^\/ai-tools\/([^/]+)$/);
    const tool = match && tools.find((item) => item.id === decodeURIComponent(match[1]));
    if (!tool) return json(404, errorBody('RESOURCE_NOT_FOUND'));
    if (method === 'GET') return json(200, { data: tool });
    if (method === 'PATCH') {
      const parsed = updateAiToolInputSchema.safeParse(body);
      if (!parsed.success) return validationError(parsed.error);
      Object.assign(tool, parsed.data, { updatedAt: nextTimestamp() });
      return json(200, { data: tool });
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
    return handle(method, path, query, body);
  });

  return {
    fetch,
    tools,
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
