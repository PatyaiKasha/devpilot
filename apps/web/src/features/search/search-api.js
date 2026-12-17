// The Search endpoint the web app uses (contract §8.9, G-21), checked against
// the shared schemas from @devpilot/contracts. Rejects with an ApiClientError
// (src/api/api-errors.js), or with the AbortError of an aborted `signal`.
import { SEARCH_TYPES, searchResultSchema } from '@devpilot/contracts';

import { getApiClient } from '../../api/index.js';

/**
 * `GET /search`: `{ data: SearchResult[], meta }`. `types` is an array of
 * search types; every type (the default) is sent as no `types` at all.
 */
export function searchRecords({ q, types, page, pageSize }, { signal } = {}) {
  const allTypes = types === undefined || types.length === SEARCH_TYPES.length;
  return getApiClient().list('/search', {
    itemSchema: searchResultSchema,
    query: { q, types: allTypes ? undefined : types.join(','), page, pageSize },
    signal,
  });
}
