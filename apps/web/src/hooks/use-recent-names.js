import { useCallback, useState } from 'react';

import { PAGINATION } from '@devpilot/contracts';

import { namesByUse } from '../components/form/list-text.js';

import { useApiResource } from './use-api-resource.js';

/**
 * Names to suggest for a list field (labels, tags): those of the most
 * recently updated records, the most used first. One page only, because
 * records come with their whole text.
 *
 * `list(query, { signal })` is a list call of a feature's API module, `key`
 * names it, and `namesOf(record)` picks the names. Returns `{ names, load }`:
 * nothing is requested before `load()`, for the first focus of the field.
 * `names` is empty until loaded, and stays empty if the request fails: the
 * field works without suggestions.
 */
export function useRecentNames(key, list, namesOf) {
  const [wanted, setWanted] = useState(false);
  const resource = useApiResource(wanted ? key : null, (signal) =>
    list({ sortBy: 'updatedAt', sortOrder: 'desc', page: 1, pageSize: PAGINATION.MAX_PAGE_SIZE }, { signal }),
  );
  const load = useCallback(() => setWanted(true), []);
  return { names: resource.status === 'success' ? namesByUse(resource.data.data.map(namesOf)) : [], load };
}
