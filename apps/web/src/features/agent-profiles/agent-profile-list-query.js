// The Agent Profiles list state lives in the page URL (`/agents?role=…`), so
// a reload, the back button and a shared link show the same list. Values are
// checked with the contract's own query schema; an invalid value falls back
// to its default instead of breaking the page.
import { listAgentProfilesQuerySchema } from '@devpilot/contracts';

const FILTERS = ['q', 'role', 'isEnabled'];
const PARAMS = [...FILTERS, 'sortBy', 'sortOrder', 'page'];

export const DEFAULT_LIST_PARAMS = Object.freeze(listAgentProfilesQuerySchema.parse({}));

/** Sort choices: one option per `sortBy` + `sortOrder` pair. */
export const SORT_OPTIONS = Object.freeze([
  { value: 'updatedAt:desc', label: 'Recently updated' },
  { value: 'updatedAt:asc', label: 'Least recently updated' },
  { value: 'createdAt:desc', label: 'Newest first' },
  { value: 'createdAt:asc', label: 'Oldest first' },
  { value: 'name:asc', label: 'Name A–Z' },
  { value: 'name:desc', label: 'Name Z–A' },
]);

/**
 * List parameters from `router.query`:
 * `{ q, role, isEnabled, sortBy, sortOrder, page, pageSize }`.
 * Filters are undefined when not set; `isEnabled` is a boolean when set;
 * `role` is trimmed (an exact, case-sensitive match on the server, G-20).
 */
export function parseListParams(query = {}) {
  const params = { ...DEFAULT_LIST_PARAMS };
  for (const name of PARAMS) {
    const value = query[name];
    if (typeof value !== 'string') continue;
    const parsed = listAgentProfilesQuerySchema.safeParse({ [name]: value });
    if (parsed.success) params[name] = parsed.data[name];
  }
  return params;
}

/** The `router.query` for list parameters: defaults and unset filters are left out, so `/agents` stays clean. */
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
