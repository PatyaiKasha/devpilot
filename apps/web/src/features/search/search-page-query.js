// The search page state lives in its URL (`/search?q=…&type=…&page=…`), so a
// reload, the back button and a shared link show the same results. Invalid
// values fall back to their defaults instead of breaking the page.
import { PAGINATION, SEARCH_LIMITS, SEARCH_TYPES } from '@devpilot/contracts';

/**
 * Page parameters from `router.query`: `{ q, type, page }`. `q` is the
 * trimmed text (cut to 200 characters, '' when missing); `type` is one
 * search type, or undefined for every type; `page` is a positive integer.
 */
export function parseSearchPageParams(query = {}) {
  const q = typeof query.q === 'string' ? query.q.trim().slice(0, SEARCH_LIMITS.Q_MAX) : '';
  const type = SEARCH_TYPES.includes(query.type) ? query.type : undefined;
  const page = typeof query.page === 'string' && /^[1-9]\d{0,8}$/.test(query.page) ? Number(query.page) : PAGINATION.DEFAULT_PAGE;
  return { q, type, page };
}

/** The `router.query` for page parameters: empty and default values are left out. */
export function toSearchPageQuery({ q, type, page }) {
  const query = {};
  if (q) query.q = q;
  if (type) query.type = type;
  if (page && page !== PAGINATION.DEFAULT_PAGE) query.page = String(page);
  return query;
}

/** The search page address for `q` (and an optional `type`), as a Next.js URL object. */
export function searchPageHref(q, type) {
  return { pathname: '/search', query: toSearchPageQuery({ q: q.trim(), type }) };
}
