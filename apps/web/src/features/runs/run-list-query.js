// The Runs list state lives in the page URL (`/runs?status=failed`), so a
// reload, the back button and a shared link show the same list. Values are
// checked with the contract's own query schema; an invalid value falls back
// to its default instead of breaking the page.
import { listExecutionsQuerySchema } from '@devpilot/contracts';

const FILTERS = ['projectId', 'agentProfileId', 'taskId', 'status'];
const PARAMS = [...FILTERS, 'sortBy', 'sortOrder', 'page'];

export const DEFAULT_LIST_PARAMS = Object.freeze(listExecutionsQuerySchema.parse({}));

/** Sort choices: one option per `sortBy` + `sortOrder` pair. */
export const SORT_OPTIONS = Object.freeze([
  { value: 'createdAt:desc', label: 'Newest first' },
  { value: 'createdAt:asc', label: 'Oldest first' },
  { value: 'updatedAt:desc', label: 'Recently updated' },
  { value: 'updatedAt:asc', label: 'Least recently updated' },
]);

/** List parameters from `router.query`; filters are undefined when not set. */
export function parseListParams(query = {}) {
  const params = { ...DEFAULT_LIST_PARAMS };
  for (const name of PARAMS) {
    const value = query[name];
    if (typeof value !== 'string') continue;
    const parsed = listExecutionsQuerySchema.safeParse({ [name]: value });
    if (parsed.success) params[name] = parsed.data[name];
  }
  return params;
}

/** The `router.query` for list parameters: defaults and unset filters are left out, so `/runs` stays clean. */
export function toRouterQuery(params) {
  const query = {};
  for (const name of PARAMS) {
    const value = params[name];
    if (value === undefined || value === '' || value === DEFAULT_LIST_PARAMS[name]) continue;
    query[name] = String(value);
  }
  return query;
}

/** Whether any filter narrows the list. */
export function hasFilters(params) {
  return FILTERS.some((name) => params[name] !== undefined);
}

/** `params` with every filter cleared, sort kept, back on page 1. */
export function clearFilters(params) {
  const cleared = { ...params, page: DEFAULT_LIST_PARAMS.page };
  for (const name of FILTERS) cleared[name] = undefined;
  return cleared;
}
