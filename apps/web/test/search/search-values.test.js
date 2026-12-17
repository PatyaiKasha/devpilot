import { SEARCH_TYPES } from '@devpilot/contracts';
import { describe, expect, it } from 'vitest';

import { nextActiveIndex } from '../../src/features/search/components/global-search.js';
import {
  groupSearchResults,
  isSearchable,
  SEARCH_TYPE_LABELS,
  SEARCH_TYPE_OPTIONS,
} from '../../src/features/search/search-display.js';
import {
  parseSearchPageParams,
  searchPageHref,
  toSearchPageQuery,
} from '../../src/features/search/search-page-query.js';

const result = (type, title) => ({ type, id: title, title });

describe('search display', () => {
  it('has a label and a filter option for every search type, in contract order', () => {
    expect(Object.keys(SEARCH_TYPE_LABELS)).toEqual(SEARCH_TYPES);
    expect(SEARCH_TYPE_OPTIONS.map((option) => option.value)).toEqual(SEARCH_TYPES);
  });

  it('searches from 2 characters, trimmed', () => {
    expect(isSearchable('ab')).toBe(true);
    expect(isSearchable(' a ')).toBe(false);
    expect(isSearchable('')).toBe(false);
    expect(isSearchable(undefined)).toBe(false);
  });

  it('groups results by type in contract order and keeps the API order inside a group', () => {
    const groups = groupSearchResults([
      result('knowledge', 'Doc B'),
      result('projects', 'Project'),
      result('knowledge', 'Doc A'),
      result('agent-profiles', 'Profile'),
    ]);
    expect(groups.map((group) => [group.label, group.results.map((item) => item.title)])).toEqual([
      ['Projects', ['Project']],
      ['Knowledge documents', ['Doc B', 'Doc A']],
      ['Agent profiles', ['Profile']],
    ]);
    expect(groupSearchResults([])).toEqual([]);
  });
});

describe('search page query', () => {
  it('reads q, type and page, falling back on invalid values', () => {
    expect(parseSearchPageParams({})).toEqual({ q: '', type: undefined, page: 1 });
    expect(parseSearchPageParams({ q: '  agent ', type: 'knowledge', page: '3' })).toEqual({
      q: 'agent',
      type: 'knowledge',
      page: 3,
    });
    expect(parseSearchPageParams({ q: ['a', 'b'], type: 'secrets', page: '0' })).toEqual({
      q: '',
      type: undefined,
      page: 1,
    });
    expect(parseSearchPageParams({ page: '-2' }).page).toBe(1);
    expect(parseSearchPageParams({ page: '1.5' }).page).toBe(1);
    expect(parseSearchPageParams({ q: 'x'.repeat(250) }).q).toHaveLength(200);
  });

  it('leaves empty and default values out of the URL', () => {
    expect(toSearchPageQuery({ q: '', type: undefined, page: 1 })).toEqual({});
    expect(toSearchPageQuery({ q: 'agent', type: 'tasks', page: 2 })).toEqual({ q: 'agent', type: 'tasks', page: '2' });
    expect(searchPageHref('  agent  ')).toEqual({ pathname: '/search', query: { q: 'agent' } });
  });
});

describe('quick search keyboard', () => {
  it('moves through the options and wraps around', () => {
    expect(nextActiveIndex(-1, 1, 3)).toBe(0);
    expect(nextActiveIndex(-1, -1, 3)).toBe(2);
    expect(nextActiveIndex(0, 1, 3)).toBe(1);
    expect(nextActiveIndex(2, 1, 3)).toBe(0);
    expect(nextActiveIndex(0, -1, 3)).toBe(2);
    expect(nextActiveIndex(5, 1, 3)).toBe(0);
    expect(nextActiveIndex(-1, 1, 0)).toBe(-1);
  });
});
