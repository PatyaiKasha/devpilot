import { describe, expect, it } from 'vitest';

import {
  buildPaginationMeta,
  listResponseSchema,
  paginationMetaSchema,
  paginationQuerySchema,
  successResponseSchema,
} from '../src/index.js';
import { z } from 'zod';

const ok = (schema, value) => schema.safeParse(value).success;

describe('paginationQuerySchema (contract §4)', () => {
  it('defaults to page 1, pageSize 20', () => {
    expect(paginationQuerySchema.parse({})).toEqual({ page: 1, pageSize: 20 });
  });

  it('parses query-string values', () => {
    expect(paginationQuerySchema.parse({ page: '3', pageSize: '100' })).toEqual({ page: 3, pageSize: 100 });
  });

  it.each([
    ['page 0', { page: '0' }],
    ['pageSize 0', { pageSize: '0' }],
    ['pageSize above 100', { pageSize: '101' }],
    ['non-numeric page', { page: 'two' }],
    ['fractional pageSize', { pageSize: '2.5' }],
    ['unknown key', { limit: '20' }],
  ])('rejects %s instead of coercing', (_, query) => {
    expect(ok(paginationQuerySchema, query)).toBe(false);
  });
});

describe('paginationMetaSchema', () => {
  it('totalPages is 0 when totalItems is 0', () => {
    const meta = buildPaginationMeta({ page: 1, pageSize: 20, totalItems: 0 });
    expect(meta).toEqual({ page: 1, pageSize: 20, totalItems: 0, totalPages: 0 });
    expect(ok(paginationMetaSchema, meta)).toBe(true);
  });

  it.each([
    [1, 20, 1, 1],
    [1, 20, 20, 1],
    [2, 20, 21, 2],
    [5, 7, 100, 15],
  ])('page %i size %i items %i → %i pages', (page, pageSize, totalItems, totalPages) => {
    expect(buildPaginationMeta({ page, pageSize, totalItems }).totalPages).toBe(totalPages);
  });

  it('rejects inconsistent totalPages', () => {
    expect(ok(paginationMetaSchema, { page: 1, pageSize: 20, totalItems: 0, totalPages: 1 })).toBe(false);
    expect(ok(paginationMetaSchema, { page: 1, pageSize: 20, totalItems: 41, totalPages: 2 })).toBe(false);
  });

  it('requires all four fields', () => {
    expect(ok(paginationMetaSchema, { page: 1, pageSize: 20, totalItems: 0 })).toBe(false);
  });
});

describe('response envelopes (contract §3)', () => {
  const item = z.strictObject({ id: z.string() });

  it('successResponseSchema wraps data and rejects bare or extra shapes', () => {
    const schema = successResponseSchema(item);
    expect(ok(schema, { data: { id: 'a' } })).toBe(true);
    expect(ok(schema, { id: 'a' })).toBe(false);
    expect(ok(schema, { data: { id: 'a' }, meta: {} })).toBe(false);
  });

  it('listResponseSchema requires data array and meta', () => {
    const schema = listResponseSchema(item);
    const meta = buildPaginationMeta({ page: 1, pageSize: 20, totalItems: 1 });
    expect(ok(schema, { data: [{ id: 'a' }], meta })).toBe(true);
    expect(ok(schema, { data: [] , meta: buildPaginationMeta({ page: 1, pageSize: 20, totalItems: 0 }) })).toBe(true);
    expect(ok(schema, { data: [{ id: 'a' }] })).toBe(false);
    expect(ok(schema, { data: { id: 'a' }, meta })).toBe(false);
  });

  it('strict DTOs catch leaked persistence fields', () => {
    const schema = successResponseSchema(item);
    expect(ok(schema, { data: { id: 'a', ownerId: 'u1' } })).toBe(false);
  });
});
