import { describe, expect, it } from 'vitest';

import {
  clearFilters,
  DEFAULT_LIST_PARAMS,
  hasFilters,
  parseListParams,
  toRouterQuery,
} from '../../src/features/tasks/task-list-query.js';

const PROJECT = '11111111-1111-4111-8111-111111111111';

describe('task list query', () => {
  it('defaults to the contract defaults with no filters', () => {
    expect(parseListParams({})).toEqual(DEFAULT_LIST_PARAMS);
    expect(DEFAULT_LIST_PARAMS).toMatchObject({ page: 1, sortBy: 'updatedAt', sortOrder: 'desc' });
    expect(hasFilters(DEFAULT_LIST_PARAMS)).toBe(false);
    expect(toRouterQuery(DEFAULT_LIST_PARAMS)).toEqual({});
  });

  it('reads every filter from the URL and writes it back', () => {
    const query = {
      q: 'docs',
      projectId: PROJECT,
      status: 'in_review',
      priority: 'urgent',
      dueAfter: '2026-12-01',
      dueBefore: '2026-12-31',
      sortBy: 'dueDate',
      sortOrder: 'asc',
      page: '2',
    };
    const params = parseListParams(query);
    expect(params).toMatchObject({ ...query, page: 2 });
    expect(hasFilters(params)).toBe(true);
    expect(toRouterQuery(params)).toEqual(query);
  });

  it('reads projectId=null as global tasks and writes it back as the literal null (G-09)', () => {
    const params = parseListParams({ projectId: 'null' });
    expect(params.projectId).toBeNull();
    expect(hasFilters(params)).toBe(true);
    expect(toRouterQuery(params)).toEqual({ projectId: 'null' });
  });

  it('ignores invalid values and sort pairs the list does not offer', () => {
    expect(
      parseListParams({ status: 'archived', priority: 'none', dueAfter: '12/01/2026', page: '0', bogus: 'x' }),
    ).toEqual(DEFAULT_LIST_PARAMS);
    expect(parseListParams({ sortBy: 'position', sortOrder: 'asc' })).toMatchObject({
      sortBy: 'updatedAt',
      sortOrder: 'desc',
    });
    expect(parseListParams({ sortBy: ['dueDate', 'priority'] })).toEqual(DEFAULT_LIST_PARAMS);
  });

  it('on a project tab, takes the project from the route and never as a filter', () => {
    const scope = { projectId: PROJECT };
    const params = parseListParams({ projectId: PROJECT, status: 'done' }, scope);
    expect(params).toMatchObject({ projectId: PROJECT, status: 'done' });
    expect(hasFilters({ ...params, status: undefined }, scope)).toBe(false);
    expect(hasFilters(params, scope)).toBe(true);
    expect(toRouterQuery(params, scope)).toEqual({ projectId: PROJECT, status: 'done' });
    expect(clearFilters(params, scope)).toMatchObject({ projectId: PROJECT, status: undefined, page: 1 });
  });

  it('clears every filter but keeps the sort order', () => {
    const params = parseListParams({ q: 'a', status: 'done', projectId: 'null', sortBy: 'priority', page: '3' });
    expect(toRouterQuery(clearFilters(params))).toEqual({ sortBy: 'priority' });
  });
});
