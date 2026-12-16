import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import {
  createKnowledgeDocumentInputSchema,
  KNOWLEDGE_CATEGORIES,
  KNOWLEDGE_SORT_FIELDS,
  knowledgeDocumentIdParamsSchema,
  knowledgeDocumentListResponseSchema,
  knowledgeDocumentResponseSchema,
  knowledgeDocumentSchema,
  listKnowledgeDocumentsQuerySchema,
  updateKnowledgeDocumentInputSchema,
} from '../src/index.js';

const ok = (schema, value) => schema.safeParse(value).success;

/** The contract §7.7 example. */
const document = {
  id: 'doc_01J',
  projectId: null,
  scope: 'global',
  title: 'Frontend Coding Rules',
  category: 'coding_rules',
  content: '## JavaScript\nUse functional components...',
  tags: ['frontend', 'standards'],
  createdAt: '2026-12-13T10:00:00.000Z',
  updatedAt: '2026-12-13T10:00:00.000Z',
  archivedAt: null,
};

const projectDocument = { ...document, id: 'doc_02J', projectId: 'prj_01J', scope: 'project' };

describe('knowledgeDocumentSchema (contract §7.7)', () => {
  it('accepts the contract example (a global document)', () => {
    expect(knowledgeDocumentSchema.parse(document)).toEqual(document);
  });

  it('accepts an archived project document', () => {
    expect(ok(knowledgeDocumentSchema, { ...projectDocument, archivedAt: '2026-12-14T09:00:00.000Z' })).toBe(true);
  });

  it.each(KNOWLEDGE_CATEGORIES)('accepts category %s', (category) => {
    expect(ok(knowledgeDocumentSchema, { ...document, category })).toBe(true);
  });

  it.each(Object.keys(document))('requires %s', (key) => {
    const rest = Object.fromEntries(Object.entries(document).filter(([name]) => name !== key));
    expect(ok(knowledgeDocumentSchema, rest)).toBe(false);
  });

  it('keeps Markdown content as source text, at up to 100,000 characters', () => {
    const content = '    indented code\n\n<script>alert(1)</script>\n';
    expect(knowledgeDocumentSchema.parse({ ...document, content }).content).toBe(content);
    expect(ok(knowledgeDocumentSchema, { ...document, content: 'a'.repeat(100_000) })).toBe(true);
  });

  it.each([
    ['a global scope with a projectId', { projectId: 'prj_01J', scope: 'global' }],
    ['a project scope without a projectId', { projectId: null, scope: 'project' }],
    ['an unknown scope', { scope: 'team' }],
    ['an unknown category', { category: 'manual' }],
    ['an empty title', { title: '' }],
    ['a title over 200', { title: 'a'.repeat(201) }],
    ['empty content', { content: '' }],
    ['content over 100,000', { content: 'a'.repeat(100_001) }],
    ['a null tags', { tags: null }],
    ['a non-UTC timestamp', { updatedAt: '2026-12-13T10:00:00+01:00' }],
    ['a leaked ownerId', { ownerId: 'usr_1' }],
  ])('rejects %s', (_, change) => {
    expect(ok(knowledgeDocumentSchema, { ...document, ...change })).toBe(false);
  });

  it('converts to JSON Schema for OpenAPI', () => {
    expect(() => z.toJSONSchema(knowledgeDocumentResponseSchema, { io: 'output', unrepresentable: 'any' })).not.toThrow();
  });
});

describe('createKnowledgeDocumentInputSchema', () => {
  const required = { title: 'Rules', category: 'coding_rules', content: '# Rules' };

  it('requires title, category and content and fills defaults: global, no tags', () => {
    expect(createKnowledgeDocumentInputSchema.parse(required)).toEqual({ projectId: null, ...required, tags: [] });
  });

  it('accepts every editable field and trims text and tags', () => {
    expect(
      createKnowledgeDocumentInputSchema.parse({
        projectId: 'prj_01J',
        title: '  Frontend Coding Rules ',
        category: 'adr',
        content: '\n## JavaScript\nUse functional components.\n',
        tags: [' frontend ', 'standards'],
      }),
    ).toEqual({
      projectId: 'prj_01J',
      title: 'Frontend Coding Rules',
      category: 'adr',
      content: '## JavaScript\nUse functional components.',
      tags: ['frontend', 'standards'],
    });
  });

  it('accepts an explicit null projectId (global document)', () => {
    expect(createKnowledgeDocumentInputSchema.parse({ ...required, projectId: null }).projectId).toBeNull();
  });

  it('accepts lengths at the limits, counted after trimming', () => {
    expect(
      ok(createKnowledgeDocumentInputSchema, {
        ...required,
        title: ` ${'a'.repeat(200)} `,
        content: ` ${'a'.repeat(100_000)}\n`,
      }),
    ).toBe(true);
  });

  it.each([
    ['a missing title', { title: undefined }],
    ['a blank title', { title: '   ' }],
    ['a title over 200', { title: 'a'.repeat(201) }],
    ['a missing category', { category: undefined }],
    ['an unknown category', { category: 'manual' }],
    ['a null category', { category: null }],
    ['missing content', { content: undefined }],
    ['blank content', { content: ' \n\t ' }],
    ['null content', { content: null }],
    ['content over 100,000', { content: 'a'.repeat(100_001) }],
    ['an empty projectId', { projectId: '' }],
    ['null tags', { tags: null }],
    ['duplicate tags (G-04)', { tags: ['api', ' api '] }],
    ['21 tags (G-04)', { tags: Array.from({ length: 21 }, (_, i) => `t${i}`) }],
    ['scope (derived from projectId)', { scope: 'global' }],
    ['a matching scope', { projectId: 'prj_01J', scope: 'project' }],
    ['id', { id: 'doc_1' }],
    ['archivedAt', { archivedAt: null }],
    ['an unknown field', { contentMarkdown: '# Old name' }],
  ])('rejects %s', (_, change) => {
    expect(ok(createKnowledgeDocumentInputSchema, { ...required, ...change })).toBe(false);
  });
});

describe('updateKnowledgeDocumentInputSchema', () => {
  it('accepts a single field and leaves the rest out', () => {
    expect(updateKnowledgeDocumentInputSchema.parse({ category: 'notes' })).toEqual({ category: 'notes' });
  });

  it('moves a document between scopes with projectId and replaces tags whole', () => {
    expect(updateKnowledgeDocumentInputSchema.parse({ projectId: null, tags: [] })).toEqual({ projectId: null, tags: [] });
    expect(updateKnowledgeDocumentInputSchema.parse({ projectId: 'prj_01J' })).toEqual({ projectId: 'prj_01J' });
  });

  it.each([
    ['an empty body', {}],
    ['a null title', { title: null }],
    ['a blank title', { title: '  ' }],
    ['null content', { content: null }],
    ['blank content', { content: '\n\n' }],
    ['a null category', { category: null }],
    ['null tags', { tags: null }],
    ['scope alone', { scope: 'project' }],
    ['scope with projectId', { projectId: 'prj_01J', scope: 'project' }],
    ['archivedAt', { archivedAt: null }],
    ['updatedAt', { updatedAt: '2026-12-13T10:00:00.000Z' }],
    ['id', { id: 'doc_1', title: 'T' }],
  ])('rejects %s', (_, body) => {
    expect(ok(updateKnowledgeDocumentInputSchema, body)).toBe(false);
  });
});

describe('listKnowledgeDocumentsQuerySchema (contract §8.7)', () => {
  it('defaults: page 1, size 20, updatedAt desc (G-03), no filters', () => {
    expect(listKnowledgeDocumentsQuerySchema.parse({})).toEqual({
      page: 1,
      pageSize: 20,
      sortBy: 'updatedAt',
      sortOrder: 'desc',
    });
  });

  it('parses every documented parameter', () => {
    expect(
      listKnowledgeDocumentsQuerySchema.parse({
        page: '2',
        pageSize: '50',
        projectId: 'prj_01J',
        category: 'architecture',
        q: '  rules ',
        sortBy: 'title',
        sortOrder: 'asc',
      }),
    ).toEqual({
      page: 2,
      pageSize: 50,
      projectId: 'prj_01J',
      category: 'architecture',
      q: 'rules',
      sortBy: 'title',
      sortOrder: 'asc',
    });
  });

  it('reads the literal projectId=null as global documents only (G-09)', () => {
    expect(listKnowledgeDocumentsQuerySchema.parse({ projectId: 'null' }).projectId).toBeNull();
  });

  it('leaves projectId out when omitted: all accessible documents', () => {
    expect(listKnowledgeDocumentsQuerySchema.parse({})).not.toHaveProperty('projectId');
  });

  it.each(KNOWLEDGE_SORT_FIELDS)('accepts sortBy=%s', (sortBy) => {
    expect(listKnowledgeDocumentsQuerySchema.parse({ sortBy }).sortBy).toBe(sortBy);
  });

  it.each(KNOWLEDGE_CATEGORIES)('accepts category=%s', (category) => {
    expect(listKnowledgeDocumentsQuerySchema.parse({ category }).category).toBe(category);
  });

  it('treats an empty or blank q as not given', () => {
    expect(listKnowledgeDocumentsQuerySchema.parse({ q: '' }).q).toBeUndefined();
    expect(listKnowledgeDocumentsQuerySchema.parse({ q: '   ' }).q).toBeUndefined();
  });

  it.each([
    ['an empty projectId', { projectId: '' }],
    ['repeated projectId', { projectId: ['p1', 'p2'] }],
    ['an unknown category', { category: 'manual' }],
    ['repeated category', { category: ['adr', 'notes'] }],
    ['scope (derived, not a filter)', { scope: 'global' }],
    ['an archived filter (G-06)', { archived: 'true' }],
    ['status=all (archived documents are never listed, G-06)', { status: 'all' }],
    ['tags (not a v1 filter)', { tags: 'frontend' }],
    ['q over 200 (G-17)', { q: 'a'.repeat(201) }],
    ['sortBy outside the allow-list', { sortBy: 'category' }],
    ['a bad sortOrder', { sortOrder: 'up' }],
    ['a bad page', { page: '0' }],
    ['a page size over 100', { pageSize: '101' }],
  ])('rejects %s', (_, query) => {
    expect(ok(listKnowledgeDocumentsQuerySchema, query)).toBe(false);
  });
});

describe('knowledgeDocumentIdParamsSchema', () => {
  it('accepts any non-empty opaque ID (ADR-001)', () => {
    expect(knowledgeDocumentIdParamsSchema.parse({ documentId: 'not-a-uuid' })).toEqual({ documentId: 'not-a-uuid' });
  });

  it('rejects an empty ID and unknown params', () => {
    expect(ok(knowledgeDocumentIdParamsSchema, { documentId: '' })).toBe(false);
    expect(ok(knowledgeDocumentIdParamsSchema, { documentId: 'd1', projectId: 'p1' })).toBe(false);
  });
});

describe('knowledge response envelopes', () => {
  it('wraps one document in { data }', () => {
    expect(ok(knowledgeDocumentResponseSchema, { data: document })).toBe(true);
    expect(ok(knowledgeDocumentResponseSchema, { data: { ...document, scope: 'project' } })).toBe(false);
  });

  it('wraps a page of global and project documents in { data, meta }', () => {
    const page = {
      data: [document, projectDocument],
      meta: { page: 1, pageSize: 20, totalItems: 2, totalPages: 1 },
    };
    expect(knowledgeDocumentListResponseSchema.parse(page)).toEqual(page);
    expect(ok(knowledgeDocumentListResponseSchema, { data: [document] })).toBe(false);
  });
});
