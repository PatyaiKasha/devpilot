// The Tasks list state lives in the page URL (`/tasks?status=…&priority=…`),
// so a reload, the back button and a shared link show the same list. Values
// are checked with the contract's own query schema; an invalid value falls
// back to its default instead of breaking the page.
//
// On a project's Tasks tab the project comes from the route
// (`/projects/[projectId]/tasks`), not from the filter: pass `{ projectId }`.
import { listTasksQuerySchema } from '@devpilot/contracts';

const FILTERS = ['q', 'projectId', 'status', 'priority', 'dueAfter', 'dueBefore'];
const PARAMS = [...FILTERS, 'sortBy', 'sortOrder', 'page'];

/** `projectId` filter value of global tasks (G-09). */
export const GLOBAL_TASKS = null;

export const DEFAULT_LIST_PARAMS = Object.freeze(listTasksQuerySchema.parse({}));

/** Sort choices: one option per `sortBy` + `sortOrder` pair (`position` has no UI until ordering exists). */
export const SORT_OPTIONS = Object.freeze([
  { value: 'updatedAt:desc', label: 'Recently updated' },
  { value: 'updatedAt:asc', label: 'Least recently updated' },
  { value: 'createdAt:desc', label: 'Newest first' },
  { value: 'createdAt:asc', label: 'Oldest first' },
  { value: 'dueDate:asc', label: 'Due soonest' },
  { value: 'dueDate:desc', label: 'Due latest' },
  { value: 'priority:desc', label: 'Highest priority' },
  { value: 'priority:asc', label: 'Lowest priority' },
]);

const SORT_VALUES = new Set(SORT_OPTIONS.map((option) => option.value));

function parseOne(name, value) {
  const parsed = listTasksQuerySchema.safeParse({ [name]: value });
  return parsed.success ? { ok: true, value: parsed.data[name] } : { ok: false };
}

/**
 * List parameters from `router.query`:
 * `{ q, projectId, status, priority, dueAfter, dueBefore, sortBy, sortOrder, page, pageSize }`.
 * Filters are undefined when not set; `projectId` is `null` for global tasks.
 * With `options.projectId` (a project's tab) the project is fixed and the
 * route's `projectId` is not read as a filter.
 */
export function parseListParams(query = {}, options = {}) {
  const params = { ...DEFAULT_LIST_PARAMS };
  for (const name of PARAMS) {
    const value = query[name];
    if (typeof value !== 'string' || (name === 'projectId' && 'projectId' in options)) continue;
    const parsed = parseOne(name, value);
    if (parsed.ok) params[name] = parsed.value;
  }
  if (!SORT_VALUES.has(`${params.sortBy}:${params.sortOrder}`)) {
    params.sortBy = DEFAULT_LIST_PARAMS.sortBy;
    params.sortOrder = DEFAULT_LIST_PARAMS.sortOrder;
  }
  if ('projectId' in options) params.projectId = options.projectId;
  return params;
}

/**
 * The `router.query` for list parameters: defaults and unset filters are left
 * out, so `/tasks` stays clean. Global tasks are `projectId=null`. With
 * `options.projectId` the route's `[projectId]` is filled instead.
 */
export function toRouterQuery(params, options = {}) {
  const query = {};
  for (const name of PARAMS) {
    if (name === 'projectId' && 'projectId' in options) continue;
    const value = params[name];
    if (value === undefined || value === '' || value === DEFAULT_LIST_PARAMS[name]) continue;
    query[name] = value === null ? 'null' : String(value);
  }
  if ('projectId' in options) query.projectId = options.projectId;
  return query;
}

/** Whether any filter narrows the list (the project of a project's tab does not count). */
export function hasFilters(params, options = {}) {
  return FILTERS.some(
    (name) => !(name === 'projectId' && 'projectId' in options) && params[name] !== undefined,
  );
}

/** `params` with every filter cleared, sort kept, back on page 1. */
export function clearFilters(params, options = {}) {
  const cleared = { ...params, page: DEFAULT_LIST_PARAMS.page };
  for (const name of FILTERS) cleared[name] = undefined;
  if ('projectId' in options) cleared.projectId = options.projectId;
  return cleared;
}

