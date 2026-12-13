import { describe, expect, it } from 'vitest';

import {
  dateOnlySchema,
  dateTimeSchema,
  idSchema,
  queryBooleanSchema,
  queryIntSchema,
  queryNullableIdSchema,
  sortQueryShape,
} from '../src/index.js';
import { z } from 'zod';

const ok = (schema, value) => schema.safeParse(value).success;

describe('idSchema (ADR-001: opaque non-empty string)', () => {
  it.each(['3f2b8c1e-9a1d-4c55-8e0f-2b6a7d9c1e44', 'prj_01J9ZK', 'x'])('accepts %s', (v) => {
    expect(ok(idSchema, v)).toBe(true);
  });

  it('does not validate a format: any non-empty string is an ID', () => {
    expect(ok(idSchema, 'not-a-uuid')).toBe(true);
  });

  it.each([['empty', ''], ['whitespace', '   '], ['number', 42], ['null', null]])('rejects %s', (_, v) => {
    expect(ok(idSchema, v)).toBe(false);
  });

  it('trims surrounding whitespace', () => {
    expect(idSchema.parse('  abc  ')).toBe('abc');
  });
});

describe('dateTimeSchema (ISO 8601 UTC)', () => {
  it.each(['2026-12-13T10:00:00.000Z', '2026-12-13T10:00:00Z'])('accepts %s', (v) => {
    expect(ok(dateTimeSchema, v)).toBe(true);
  });

  it.each([
    ['offset instead of Z', '2026-12-13T10:00:00+02:00'],
    ['no timezone', '2026-12-13T10:00:00'],
    ['date-only', '2026-12-13'],
    ['Date object', new Date('2026-12-13T10:00:00Z')],
  ])('rejects %s', (_, v) => {
    expect(ok(dateTimeSchema, v)).toBe(false);
  });
});

describe('dateOnlySchema (YYYY-MM-DD, not a timestamp)', () => {
  it.each(['2026-12-20', '2024-02-29'])('accepts %s', (v) => {
    expect(ok(dateOnlySchema, v)).toBe(true);
  });

  it.each([
    ['datetime', '2026-12-20T00:00:00.000Z'],
    ['impossible day', '2026-02-30'],
    ['non-leap Feb 29', '2025-02-29'],
    ['wrong format', '20.12.2026'],
    ['single-digit month', '2026-1-05'],
  ])('rejects %s', (_, v) => {
    expect(ok(dateOnlySchema, v)).toBe(false);
  });

  it('date and datetime schemas do not accept each other', () => {
    expect(ok(dateTimeSchema, '2026-12-20')).toBe(false);
    expect(ok(dateOnlySchema, '2026-12-20T10:00:00.000Z')).toBe(false);
  });
});

describe('query parsing is strict (contract §4: no silent coercion)', () => {
  it('queryIntSchema parses digit strings only', () => {
    expect(queryIntSchema.parse('25')).toBe(25);
    expect(queryIntSchema.parse(3)).toBe(3);
    for (const bad of ['', ' 2', '1.5', '1e2', 'abc', '-1', 1.5]) {
      expect(ok(queryIntSchema, bad), `value ${JSON.stringify(bad)}`).toBe(false);
    }
  });

  it('queryBooleanSchema accepts only true/false (G-11)', () => {
    expect(queryBooleanSchema.parse('true')).toBe(true);
    expect(queryBooleanSchema.parse('false')).toBe(false);
    for (const bad of ['1', '0', 'yes', 'TRUE', '']) {
      expect(ok(queryBooleanSchema, bad), `value ${JSON.stringify(bad)}`).toBe(false);
    }
  });

  it('queryNullableIdSchema maps literal "null" to null (G-09)', () => {
    expect(queryNullableIdSchema.parse('null')).toBeNull();
    expect(queryNullableIdSchema.parse('abc')).toBe('abc');
    expect(ok(queryNullableIdSchema, '')).toBe(false);
  });
});

describe('sortQueryShape (G-03)', () => {
  const schema = z.strictObject(sortQueryShape(['name', 'createdAt', 'updatedAt']));

  it('defaults to updatedAt desc', () => {
    expect(schema.parse({})).toEqual({ sortBy: 'updatedAt', sortOrder: 'desc' });
  });

  it('accepts allow-listed fields and orders', () => {
    expect(schema.parse({ sortBy: 'name', sortOrder: 'asc' })).toEqual({ sortBy: 'name', sortOrder: 'asc' });
  });

  it('rejects fields that are not allow-listed', () => {
    expect(ok(schema, { sortBy: 'ownerId' })).toBe(false);
    expect(ok(schema, { sortOrder: 'DESC' })).toBe(false);
  });

  it('refuses a default that is not allow-listed', () => {
    expect(() => sortQueryShape(['title'])).toThrow(/defaultSortBy/);
  });
});
