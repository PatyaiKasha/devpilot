import { PAGINATION } from '@devpilot/contracts';

/**
 * Every record of a list endpoint, as an array: its pages of the largest size
 * (contract §4) one after another. For choices and names, which need them all;
 * a screen that shows a list keeps its own pages.
 *
 * `list(query, { signal })` is a list call of a feature's API module, `query`
 * its filters and order. A record added while the pages load can shift the
 * last one of a page onto the next, so repeats are dropped.
 */
export async function listAll(list, query, { signal } = {}) {
  const byId = new Map();
  let page = 1;
  let totalPages;
  do {
    const { data, meta } = await list({ ...query, page, pageSize: PAGINATION.MAX_PAGE_SIZE }, { signal });
    for (const item of data) byId.set(item.id, item);
    totalPages = meta.totalPages;
    page += 1;
  } while (page <= totalPages);
  return [...byId.values()];
}
