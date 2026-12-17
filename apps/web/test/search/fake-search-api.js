// An in-memory stand-in for `GET /search` (contract §8.9) behind a fake
// `fetch`. The query is checked with the contract's own schema, and responses
// use the real envelope, so tests run through the real API client.
import { searchQuerySchema, searchResultUrl } from '@devpilot/contracts';
import { vi } from 'vitest';

const PREFIX = '/api/v1';

function json(status, body) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

function errorBody(code) {
  return { error: { code, message: `${code} (server text)`, requestId: 'req_fake' } };
}

let lastId = 0;

/** A search result with defaults; `url` follows `type` and `id` (G-21). */
export function makeResult({ type = 'projects', title = 'Result', excerpt = null, ...rest } = {}) {
  lastId += 1;
  const id = rest.id ?? `00000000-0000-4000-8000-${String(lastId).padStart(12, '0')}`;
  return { type, id, title, excerpt, url: searchResultUrl(type, id), updatedAt: '2026-12-10T10:00:00.000Z' };
}

/**
 * `createFakeSearchApi(results)` returns `{ fetch, requests, failNext, hold, release }`.
 * A result matches when its title contains `q` (case ignored); results keep
 * the given order (the API's relevance order).
 */
export function createFakeSearchApi(results = []) {
  const requests = [];
  let failure = null;
  let held = null;

  const fetch = vi.fn(async (url, init = {}) => {
    const { pathname, searchParams } = new URL(url);
    const path = pathname.slice(PREFIX.length);
    const query = Object.fromEntries(searchParams);
    requests.push({ method: init.method ?? 'GET', path, query });

    if (held) await held.promise;
    if (init.signal?.aborted) throw new DOMException('aborted', 'AbortError');
    if (failure) {
      const { status, code } = failure;
      failure = null;
      return json(status, errorBody(code));
    }
    if (path !== '/search') return json(404, errorBody('RESOURCE_NOT_FOUND'));

    const parsed = searchQuerySchema.safeParse(query);
    if (!parsed.success) return json(400, errorBody('VALIDATION_ERROR'));
    const { q, types, page, pageSize } = parsed.data;
    const matching = results.filter(
      (result) => types.includes(result.type) && result.title.toLowerCase().includes(q.toLowerCase()),
    );
    const totalItems = matching.length;
    return json(200, {
      data: matching.slice((page - 1) * pageSize, page * pageSize),
      meta: { page, pageSize, totalItems, totalPages: totalItems === 0 ? 0 : Math.ceil(totalItems / pageSize) },
    });
  });

  return {
    fetch,
    requests,
    failNext(error) {
      failure = error;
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
