import { describe, expect, it } from 'vitest';

import {
  clearFilters,
  DEFAULT_LIST_PARAMS,
  hasFilters,
  parseListParams,
  SORT_OPTIONS,
  toRouterQuery,
} from '../../src/features/ai-tools/ai-tool-list-query.js';

describe('AI tool list query', () => {
  it('defaults to the contract defaults with no filters', () => {
    expect(parseListParams({})).toEqual(DEFAULT_LIST_PARAMS);
    expect(DEFAULT_LIST_PARAMS).toMatchObject({ page: 1, pageSize: 20, sortBy: 'updatedAt', sortOrder: 'desc' });
    expect(hasFilters(DEFAULT_LIST_PARAMS)).toBe(false);
    expect(toRouterQuery(DEFAULT_LIST_PARAMS)).toEqual({});
  });

  it('reads every filter from the URL and writes it back', () => {
    const query = { q: 'code', category: 'ide', isEnabled: 'false', sortBy: 'name', sortOrder: 'asc', page: '2' };
    const params = parseListParams(query);
    expect(params).toMatchObject({ q: 'code', category: 'ide', isEnabled: false, sortBy: 'name', page: 2 });
    expect(hasFilters(params)).toBe(true);
    expect(toRouterQuery(params)).toEqual(query);
    expect(toRouterQuery(parseListParams({ isEnabled: 'true' }))).toEqual({ isEnabled: 'true' });
  });

  it('ignores invalid values and unknown keys', () => {
    const params = parseListParams({ category: 'browser', isEnabled: 'yes', sortBy: 'category', page: '0', extra: 'x' });
    expect(params).toEqual(DEFAULT_LIST_PARAMS);
  });

  it('clears filters, keeps the sort and goes back to page 1', () => {
    const params = parseListParams({ q: 'a', category: 'design', isEnabled: 'true', sortBy: 'name', page: '3' });
    const cleared = clearFilters(params);
    expect(cleared).toMatchObject({ q: undefined, category: undefined, isEnabled: undefined, sortBy: 'name', page: 1 });
    expect(hasFilters(cleared)).toBe(false);
  });

  it('offers only sort fields the contract accepts', () => {
    for (const { value } of SORT_OPTIONS) {
      const [sortBy, sortOrder] = value.split(':');
      expect(parseListParams({ sortBy, sortOrder })).toMatchObject({ sortBy, sortOrder });
    }
  });
});
