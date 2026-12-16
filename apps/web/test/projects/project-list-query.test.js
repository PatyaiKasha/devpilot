import { describe, expect, it } from 'vitest';

import {
  DEFAULT_LIST_PARAMS,
  parseListParams,
  SORT_OPTIONS,
  toRouterQuery,
} from '../../src/features/projects/project-list-query.js';

describe('parseListParams', () => {
  it('uses the contract defaults (active, updatedAt desc, page 1)', () => {
    expect(parseListParams({})).toEqual({
      page: 1,
      pageSize: 20,
      status: 'active',
      q: undefined,
      sortBy: 'updatedAt',
      sortOrder: 'desc',
    });
  });

  it('reads valid values and trims the search', () => {
    expect(
      parseListParams({ q: '  pilot ', status: 'all', sortBy: 'name', sortOrder: 'asc', page: '3' }),
    ).toMatchObject({ q: 'pilot', status: 'all', sortBy: 'name', sortOrder: 'asc', page: 3 });
  });

  it('falls back to the default for each invalid value and ignores the rest', () => {
    const params = parseListParams({
      status: 'deleted',
      sortBy: 'status',
      sortOrder: 'up',
      page: '0',
      q: 'x'.repeat(201),
      pageSize: '100',
      projectId: 'p1',
    });
    expect(params).toEqual(DEFAULT_LIST_PARAMS);
  });

  it('ignores repeated parameters (arrays) and an empty search', () => {
    expect(parseListParams({ status: ['all', 'archived'], q: '   ' })).toEqual(DEFAULT_LIST_PARAMS);
  });
});

describe('toRouterQuery', () => {
  it('leaves defaults and empty values out', () => {
    expect(toRouterQuery(DEFAULT_LIST_PARAMS)).toEqual({});
    expect(toRouterQuery({ ...DEFAULT_LIST_PARAMS, q: '' })).toEqual({});
  });

  it('keeps the values that differ from the defaults, as strings', () => {
    expect(toRouterQuery({ ...DEFAULT_LIST_PARAMS, q: 'pilot', status: 'archived', sortBy: 'name', page: 2 })).toEqual({
      q: 'pilot',
      status: 'archived',
      sortBy: 'name',
      page: '2',
    });
  });

  it('round-trips through parseListParams', () => {
    const params = { ...DEFAULT_LIST_PARAMS, q: 'a b', status: 'all', sortBy: 'createdAt', sortOrder: 'asc', page: 4 };
    expect(parseListParams(toRouterQuery(params))).toEqual(params);
  });
});

describe('SORT_OPTIONS', () => {
  it('offers every sort field of the contract in both orders', () => {
    const values = SORT_OPTIONS.map((option) => option.value).toSorted();
    expect(values).toEqual(
      ['createdAt:asc', 'createdAt:desc', 'name:asc', 'name:desc', 'updatedAt:asc', 'updatedAt:desc'],
    );
  });
});
