import { describe, expect, it } from 'vitest';

import {
  PAGINATION,
  SEARCH_LIMITS,
  SEARCH_TYPES,
  searchQuerySchema,
  searchResponseSchema,
  searchResultSchema,
  searchResultUrl,
} from '../src/index.js';

const ok = (schema, value) => schema.safeParse(value).success;

/** The contract §8.9 example, with the G-21 `url`. */
const result = {
  type: 'projects',
  id: 'prj_01J',
  title: 'DevPilot',
  excerpt: 'Personal AI Development Workspace',
  url: '/projects/prj_01J',
  updatedAt: '2026-12-13T10:00:00.000Z',
};

describe('searchQuerySchema (contract §8.9, G-14, G-21)', () => {
  it('requires q and defaults types to every type and the pagination', () => {
    expect(searchQuerySchema.parse({ q: 'dev' })).toEqual({
      q: 'dev',
      types: [...SEARCH_TYPES],
      page: PAGINATION.DEFAULT_PAGE,
      pageSize: PAGINATION.DEFAULT_PAGE_SIZE,
    });
    expect(SEARCH_TYPES).toEqual(['projects', 'tasks', 'knowledge', 'ai-tools', 'ai-models', 'agent-profiles']);
  });

  it('trims q and accepts 2–200 characters', () => {
    expect(searchQuerySchema.parse({ q: '  ab  ' }).q).toBe('ab');
    expect(ok(searchQuerySchema, { q: 'x'.repeat(SEARCH_LIMITS.Q_MAX) })).toBe(true);
  });

  it.each([
    ['a missing q', {}],
    ['an empty q', { q: '' }],
    ['a one-character q after trimming', { q: '  a ' }],
    ['a q over 200 characters', { q: 'x'.repeat(201) }],
    ['a repeated q', { q: ['ab', 'cd'] }],
  ])('rejects %s', (_case, query) => {
    expect(ok(searchQuerySchema, query)).toBe(false);
  });

  it('parses comma-separated types, trimming each, in the given order', () => {
    expect(searchQuerySchema.parse({ q: 'dev', types: ' knowledge , projects' }).types).toEqual(['knowledge', 'projects']);
    expect(searchQuerySchema.parse({ q: 'dev', types: SEARCH_TYPES.join(',') }).types).toEqual([...SEARCH_TYPES]);
  });

  it.each(SEARCH_TYPES)('accepts the single type %s', (type) => {
    expect(searchQuerySchema.parse({ q: 'dev', types: type }).types).toEqual([type]);
  });

  it.each([
    ['an empty value', ''],
    ['an empty item', 'projects,,tasks'],
    ['a trailing comma', 'projects,'],
    ['an unknown type', 'projects,users'],
    ['a type in another case', 'Projects'],
    ['a singular type', 'project'],
    ['a repeated type', 'tasks, tasks'],
    ['a repeated parameter', ['projects', 'tasks']],
  ])('rejects types with %s', (_case, types) => {
    expect(ok(searchQuerySchema, { q: 'dev', types })).toBe(false);
  });

  it('parses page and pageSize strictly', () => {
    expect(searchQuerySchema.parse({ q: 'dev', page: '2', pageSize: '50' })).toMatchObject({ page: 2, pageSize: 50 });
    expect(ok(searchQuerySchema, { q: 'dev', pageSize: String(PAGINATION.MAX_PAGE_SIZE + 1) })).toBe(false);
    expect(ok(searchQuerySchema, { q: 'dev', page: '0' })).toBe(false);
  });

  it.each([
    ['sortBy (the order is fixed, G-14)', { sortBy: 'updatedAt' }],
    ['sortOrder', { sortOrder: 'desc' }],
    ['an unknown parameter', { projectId: 'prj_01J' }],
  ])('rejects %s', (_case, extra) => {
    expect(ok(searchQuerySchema, { q: 'dev', ...extra })).toBe(false);
  });
});

describe('searchResultUrl (G-21)', () => {
  it.each([
    ['projects', '/projects/id_1'],
    ['tasks', '/tasks?taskId=id_1'],
    ['knowledge', '/knowledge/id_1'],
    ['ai-tools', '/tools?toolId=id_1'],
    ['ai-models', '/models?modelId=id_1'],
    ['agent-profiles', '/agents/id_1'],
  ])('gives %s the address %s', (type, url) => {
    expect(searchResultUrl(type, 'id_1')).toBe(url);
  });

  it('encodes the ID and refuses an unknown type', () => {
    expect(searchResultUrl('projects', 'a/b?c')).toBe('/projects/a%2Fb%3Fc');
    expect(() => searchResultUrl('users', 'id_1')).toThrow();
  });
});

describe('searchResultSchema (contract §8.9, G-21)', () => {
  it('accepts the contract example', () => {
    expect(searchResultSchema.parse(result)).toEqual(result);
  });

  it.each(SEARCH_TYPES)('accepts a %s result at its own address', (type) => {
    expect(ok(searchResultSchema, { ...result, type, url: searchResultUrl(type, result.id) })).toBe(true);
  });

  it('accepts a null excerpt and the longest title and excerpt', () => {
    expect(ok(searchResultSchema, { ...result, excerpt: null })).toBe(true);
    expect(
      ok(searchResultSchema, {
        ...result,
        title: 'x'.repeat(SEARCH_LIMITS.TITLE_MAX),
        excerpt: 'x'.repeat(SEARCH_LIMITS.EXCERPT_MAX),
      }),
    ).toBe(true);
  });

  it.each(Object.keys(result))('requires %s', (key) => {
    const rest = Object.fromEntries(Object.entries(result).filter(([name]) => name !== key));
    expect(ok(searchResultSchema, rest)).toBe(false);
  });

  it.each([
    ['an unknown type', { type: 'users' }],
    ['an empty title', { title: '' }],
    ['a title over 200 characters', { title: 'x'.repeat(201) }],
    ['an empty excerpt (null instead)', { excerpt: '' }],
    ['an excerpt over 200 characters (never a full body)', { excerpt: 'x'.repeat(201) }],
    ["another type's address", { url: '/tasks?taskId=prj_01J' }],
    ["another record's address", { url: '/projects/prj_02J' }],
    ['an absolute URL', { url: 'https://devpilot.example/projects/prj_01J' }],
    ['a date-only updatedAt', { updatedAt: '2026-12-13' }],
    ['an unknown field', { score: 0.9 }],
    ['the full instructions field', { instructions: 'Review the proposed changes.' }],
  ])('rejects %s', (_case, override) => {
    expect(ok(searchResultSchema, { ...result, ...override })).toBe(false);
  });
});

describe('searchResponseSchema', () => {
  it('accepts a page of results with its meta', () => {
    const body = {
      data: [result, { ...result, type: 'tasks', id: 'tsk_01J', url: '/tasks?taskId=tsk_01J', excerpt: null }],
      meta: { page: 1, pageSize: 20, totalItems: 2, totalPages: 1 },
    };
    expect(searchResponseSchema.parse(body)).toEqual(body);
  });

  it('accepts no results, and rejects a result without its meta', () => {
    expect(ok(searchResponseSchema, { data: [], meta: { page: 1, pageSize: 20, totalItems: 0, totalPages: 0 } })).toBe(true);
    expect(ok(searchResponseSchema, { data: [result] })).toBe(false);
  });
});
