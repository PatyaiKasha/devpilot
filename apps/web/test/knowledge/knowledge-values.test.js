import { KNOWLEDGE_CATEGORIES } from '@devpilot/contracts';
import { describe, expect, it } from 'vitest';

import {
  categoryLabel,
  documentListHref,
  KNOWLEDGE_CATEGORY_OPTIONS,
  scopeLabel,
} from '../../src/features/knowledge/knowledge-display.js';
import {
  changedFields,
  documentToFormValues,
  emptyKnowledgeFormValues,
  GLOBAL_SCOPE,
  validateKnowledgeForm,
} from '../../src/features/knowledge/knowledge-form-values.js';
import {
  clearFilters,
  DEFAULT_LIST_PARAMS,
  hasFilters,
  parseListParams,
  toRouterQuery,
} from '../../src/features/knowledge/knowledge-list-query.js';

import { makeDocument } from './fake-knowledge-api.js';

describe('knowledge display', () => {
  it('labels every contract category, in contract order', () => {
    expect(KNOWLEDGE_CATEGORY_OPTIONS.map((option) => option.value)).toEqual(KNOWLEDGE_CATEGORIES);
    expect(categoryLabel('adr')).toBe('ADR');
    expect(categoryLabel('api_documentation')).toBe('API documentation');
  });

  it('names a scope and the list a document belongs to', () => {
    const global = makeDocument();
    const own = makeDocument({ projectId: 'prj_1' });
    expect(scopeLabel(global, undefined)).toBe('Global');
    expect(scopeLabel(own, { name: 'Alpha', status: 'active' })).toBe('Alpha');
    expect(scopeLabel(own, { name: 'Old', status: 'archived' })).toBe('Old (archived)');
    expect(scopeLabel(own, undefined)).toBe('Unknown project');
    expect(documentListHref(global)).toEqual({ pathname: '/knowledge' });
    expect(documentListHref(own)).toEqual({
      pathname: '/projects/[projectId]/knowledge',
      query: { projectId: 'prj_1' },
    });
  });
});

describe('knowledge form values', () => {
  const valid = { ...emptyKnowledgeFormValues(), title: ' Rules ', content: '# Rules', tags: 'a, , b ,' };

  it('starts global, or in the given project', () => {
    expect(emptyKnowledgeFormValues().projectId).toBe(GLOBAL_SCOPE);
    expect(emptyKnowledgeFormValues({ projectId: 'prj_1' }).projectId).toBe('prj_1');
  });

  it('builds the create payload without a scope: global is projectId null', () => {
    expect(validateKnowledgeForm(valid)).toEqual({
      input: { projectId: null, title: 'Rules', category: 'notes', content: '# Rules', tags: ['a', 'b'] },
    });
    const { input } = validateKnowledgeForm({ ...valid, projectId: 'prj_1' });
    expect(input.projectId).toBe('prj_1');
    expect(input).not.toHaveProperty('scope');
  });

  it('names each invalid field in its own words', () => {
    expect(validateKnowledgeForm({ ...valid, title: '  ', content: '' }).errors).toEqual({
      title: 'Enter a document title.',
      content: 'Write the document content.',
    });
    expect(validateKnowledgeForm({ ...valid, content: 'x'.repeat(100_001) }).errors).toEqual({
      content: 'Use at most 100,000 characters.',
    });
    expect(validateKnowledgeForm({ ...valid, tags: 'x'.repeat(51) }).errors.tags).toMatch(/at most 50 characters/);
  });

  it('round-trips a document and sends only what changed', () => {
    const document = makeDocument({ title: 'Rules', content: '# Rules', tags: ['a', 'b'], projectId: 'prj_1' });
    const values = documentToFormValues(document);
    expect(values).toEqual({ title: 'Rules', projectId: 'prj_1', category: 'notes', tags: 'a, b', content: '# Rules' });
    expect(changedFields(document, validateKnowledgeForm({ ...values, tags: 'a,b' }).input)).toEqual({});
    expect(
      changedFields(document, validateKnowledgeForm({ ...values, projectId: GLOBAL_SCOPE, tags: 'b' }).input),
    ).toEqual({ projectId: null, tags: ['b'] });
  });
});

describe('knowledge list query', () => {
  it('reads valid parameters and drops invalid ones', () => {
    expect(
      parseListParams({ q: 'rules', projectId: 'null', category: 'adr', sortBy: 'title', sortOrder: 'asc', page: '2' }),
    ).toEqual({ ...DEFAULT_LIST_PARAMS, q: 'rules', projectId: null, category: 'adr', sortBy: 'title', sortOrder: 'asc', page: 2 });
    expect(parseListParams({ category: 'poem', sortBy: 'priority', page: '-1' })).toEqual(DEFAULT_LIST_PARAMS);
  });

  it('keeps the URL clean and writes global documents as projectId=null', () => {
    expect(toRouterQuery(DEFAULT_LIST_PARAMS)).toEqual({});
    expect(toRouterQuery({ ...DEFAULT_LIST_PARAMS, projectId: null, category: 'adr' })).toEqual({
      projectId: 'null',
      category: 'adr',
    });
  });

  it('fixes the project on a project tab', () => {
    const scope = { projectId: 'prj_1' };
    const params = parseListParams({ projectId: 'prj_1', category: 'adr' }, scope);
    expect(params.projectId).toBe('prj_1');
    expect(hasFilters({ ...params, category: undefined }, scope)).toBe(false);
    expect(hasFilters(params, scope)).toBe(true);
    expect(clearFilters(params, scope)).toMatchObject({ projectId: 'prj_1', category: undefined, page: 1 });
    expect(toRouterQuery(params, scope)).toEqual({ category: 'adr', projectId: 'prj_1' });
  });
});
