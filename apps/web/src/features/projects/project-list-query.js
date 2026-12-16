// The Projects list state lives in the page URL (`/projects?q=…&status=…`),
// so a reload, the back button and a shared link show the same list. Values
// are checked with the contract's own query schema; an invalid value falls
// back to its default instead of breaking the page.
import { listProjectsQuerySchema } from '@devpilot/contracts';

const PARAMS = ['q', 'status', 'sortBy', 'sortOrder', 'page'];

export const DEFAULT_LIST_PARAMS = Object.freeze(listProjectsQuerySchema.parse({}));

/** Sort choices shown in the list: one option per `sortBy` + `sortOrder` pair. */
export const SORT_OPTIONS = Object.freeze([
  { value: 'updatedAt:desc', label: 'Recently updated' },
  { value: 'updatedAt:asc', label: 'Least recently updated' },
  { value: 'createdAt:desc', label: 'Newest first' },
  { value: 'createdAt:asc', label: 'Oldest first' },
  { value: 'name:asc', label: 'Name A–Z' },
  { value: 'name:desc', label: 'Name Z–A' },
]);

export const STATUS_OPTIONS = Object.freeze([
  { value: 'active', label: 'Active' },
  { value: 'archived', label: 'Archived' },
  { value: 'all', label: 'All' },
]);

/**
 * List parameters from `router.query`: `{ q, status, sortBy, sortOrder, page }`.
 * `q` is undefined when empty; unknown keys and invalid values are ignored.
 */
export function parseListParams(query = {}) {
  const params = { ...DEFAULT_LIST_PARAMS };
  for (const name of PARAMS) {
    const value = query[name];
    if (typeof value !== 'string') continue;
    const parsed = listProjectsQuerySchema.safeParse({ [name]: value });
    if (parsed.success) params[name] = parsed.data[name];
  }
  return params;
}

/** The `router.query` for list parameters: defaults are left out, so `/projects` stays clean. */
export function toRouterQuery(params) {
  const query = {};
  for (const name of PARAMS) {
    const value = params[name];
    if (value === undefined || value === '' || value === DEFAULT_LIST_PARAMS[name]) continue;
    query[name] = String(value);
  }
  return query;
}
