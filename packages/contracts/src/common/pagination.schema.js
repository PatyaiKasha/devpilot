import { z } from 'zod';

import { queryIntSchema } from './query.schema.js';

/** Pagination limits (contract §4). */
export const PAGINATION = Object.freeze({
  DEFAULT_PAGE: 1,
  DEFAULT_PAGE_SIZE: 20,
  MAX_PAGE_SIZE: 100,
});

/**
 * Shape of `page` / `pageSize` query fields. Spread it into an endpoint's
 * strict query object: `z.strictObject({ ...paginationQueryShape, q: ... })`.
 */
export const paginationQueryShape = {
  page: queryIntSchema.pipe(z.number().min(1)).default(PAGINATION.DEFAULT_PAGE),
  pageSize: queryIntSchema
    .pipe(z.number().min(1).max(PAGINATION.MAX_PAGE_SIZE))
    .default(PAGINATION.DEFAULT_PAGE_SIZE),
};

/** Optional `page` and `pageSize`, defaults 1 and 20 (contract §5). */
export const paginationQuerySchema = z.strictObject(paginationQueryShape);

/** `totalPages` is 0 when `totalItems` is 0. */
export function countPages(totalItems, pageSize) {
  return totalItems === 0 ? 0 : Math.ceil(totalItems / pageSize);
}

/** `meta` of every collection response (contract §3, §5). */
export const paginationMetaSchema = z
  .strictObject({
    page: z.number().int().min(1),
    pageSize: z.number().int().min(1).max(PAGINATION.MAX_PAGE_SIZE),
    totalItems: z.number().int().min(0),
    totalPages: z.number().int().min(0),
  })
  .refine((meta) => meta.totalPages === countPages(meta.totalItems, meta.pageSize), {
    message: 'totalPages must equal ceil(totalItems / pageSize), or 0 when totalItems is 0',
    path: ['totalPages'],
  });

/** Builds a consistent `meta` object for a page of results. */
export function buildPaginationMeta({ page, pageSize, totalItems }) {
  return { page, pageSize, totalItems, totalPages: countPages(totalItems, pageSize) };
}
