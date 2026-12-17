// Agent Profiles (contract §7.6, §8.6, G-03, G-04, G-05, G-08, G-11, G-16, G-17).
import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import {
  AGENT_PROFILE_SORT_FIELDS,
  agentProfileIdParamsSchema,
  agentProfileListResponseSchema,
  agentProfileResponseSchema,
  agentProfileSchema,
  createAgentProfileInputSchema,
  duplicateAgentProfileInputSchema,
  listAgentProfilesQuerySchema,
  REFERENCE_ARRAY_LIMITS,
  referenceIdArraySchema,
  updateAgentProfileInputSchema,
} from '../src/index.js';

const ok = (schema, value) => schema.safeParse(value).success;
const ids = (prefix, count) => Array.from({ length: count }, (_, index) => `${prefix}_${index}`);

/** The contract §7.6 example. */
const profile = {
  id: 'agent_01J',
  name: 'Code Reviewer',
  description: 'Reviews changes for correctness and maintainability.',
  role: 'reviewer',
  instructions: 'Review the proposed changes...',
  preferredToolId: 'tool_01J',
  preferredModelId: 'model_01J',
  capabilities: ['code_review', 'testing'],
  projectIds: ['prj_01J'],
  knowledgeDocumentIds: ['doc_01J'],
  isEnabled: true,
  createdAt: '2026-12-13T10:00:00.000Z',
  updatedAt: '2026-12-13T10:00:00.000Z',
};

describe('agentProfileSchema (contract §7.6)', () => {
  it('accepts the contract example', () => {
    expect(agentProfileSchema.parse(profile)).toEqual(profile);
  });

  it('accepts a minimal disabled profile: nulls and empty arrays', () => {
    const minimal = {
      ...profile,
      description: null,
      preferredToolId: null,
      preferredModelId: null,
      capabilities: [],
      projectIds: [],
      knowledgeDocumentIds: [],
      isEnabled: false,
    };
    expect(agentProfileSchema.parse(minimal)).toEqual(minimal);
  });

  it.each(Object.keys(profile))('requires %s', (key) => {
    const rest = Object.fromEntries(Object.entries(profile).filter(([name]) => name !== key));
    expect(ok(agentProfileSchema, rest)).toBe(false);
  });

  it('accepts every length limit', () => {
    expect(
      ok(agentProfileSchema, {
        ...profile,
        name: 'a'.repeat(100),
        description: 'a'.repeat(1000),
        role: 'a'.repeat(80),
        instructions: 'a'.repeat(20_000),
        projectIds: ids('prj', 50),
        knowledgeDocumentIds: ids('doc', 50),
      }),
    ).toBe(true);
  });

  it.each([
    ['an empty name', { name: '' }],
    ['a name over 100', { name: 'a'.repeat(101) }],
    ['a description over 1,000', { description: 'a'.repeat(1001) }],
    ['an empty role', { role: '' }],
    ['a null role', { role: null }],
    ['a role over 80', { role: 'a'.repeat(81) }],
    ['empty instructions', { instructions: '' }],
    ['null instructions', { instructions: null }],
    ['instructions over 20,000', { instructions: 'a'.repeat(20_001) }],
    ['an empty preferredToolId', { preferredToolId: '' }],
    ['null capabilities', { capabilities: null }],
    ['null projectIds', { projectIds: null }],
    ['51 knowledge documents (G-05)', { knowledgeDocumentIds: ids('doc', 51) }],
    ['duplicate projectIds (G-05)', { projectIds: ['prj_1', 'prj_1'] }],
    ['a string isEnabled', { isEnabled: 'true' }],
    ['an execution status', { status: 'running' }],
    ['a leaked ownerId', { ownerId: 'usr_1' }],
    ['a non-UTC timestamp', { createdAt: '2026-12-13T10:00:00+01:00' }],
  ])('rejects %s', (_, change) => {
    expect(ok(agentProfileSchema, { ...profile, ...change })).toBe(false);
  });

  it('converts to JSON Schema for OpenAPI', () => {
    expect(() => z.toJSONSchema(agentProfileResponseSchema, { io: 'output', unrepresentable: 'any' })).not.toThrow();
    expect(() => z.toJSONSchema(createAgentProfileInputSchema, { io: 'input', unrepresentable: 'any' })).not.toThrow();
    expect(() => z.toJSONSchema(duplicateAgentProfileInputSchema, { io: 'input', unrepresentable: 'any' })).not.toThrow();
  });
});

describe('referenceIdArraySchema (G-05)', () => {
  it('accepts up to 50 unique IDs', () => {
    expect(referenceIdArraySchema.parse([])).toEqual([]);
    expect(ok(referenceIdArraySchema, ids('prj', REFERENCE_ARRAY_LIMITS.MAX_ITEMS))).toBe(true);
  });

  it('trims IDs and checks uniqueness after trimming', () => {
    expect(referenceIdArraySchema.parse([' prj_1 ', 'prj_2'])).toEqual(['prj_1', 'prj_2']);
    expect(ok(referenceIdArraySchema, ['prj_1', ' prj_1 '])).toBe(false);
  });

  it('rejects more than 50 IDs, empty IDs and non-strings', () => {
    expect(ok(referenceIdArraySchema, ids('prj', 51))).toBe(false);
    expect(ok(referenceIdArraySchema, [' '])).toBe(false);
    expect(ok(referenceIdArraySchema, [1])).toBe(false);
  });
});

describe('createAgentProfileInputSchema', () => {
  const required = { name: 'Code Reviewer', role: 'reviewer', instructions: 'Review the proposed changes.' };

  it('requires name, role and instructions and fills defaults (contract §7.6)', () => {
    expect(createAgentProfileInputSchema.parse(required)).toEqual({
      ...required,
      description: null,
      preferredToolId: null,
      preferredModelId: null,
      capabilities: [],
      projectIds: [],
      knowledgeDocumentIds: [],
      isEnabled: true,
    });
  });

  it('accepts every editable field and trims text, tags and IDs', () => {
    expect(
      createAgentProfileInputSchema.parse({
        name: '  Code Reviewer ',
        description: ' Reviews changes. ',
        role: ' reviewer ',
        instructions: '\nReview the proposed changes.\n',
        preferredToolId: 'tool_01J',
        preferredModelId: 'model_01J',
        capabilities: [' code_review ', 'testing'],
        projectIds: ['prj_01J'],
        knowledgeDocumentIds: ['doc_01J', 'doc_02J'],
        isEnabled: false,
      }),
    ).toEqual({
      name: 'Code Reviewer',
      description: 'Reviews changes.',
      role: 'reviewer',
      instructions: 'Review the proposed changes.',
      preferredToolId: 'tool_01J',
      preferredModelId: 'model_01J',
      capabilities: ['code_review', 'testing'],
      projectIds: ['prj_01J'],
      knowledgeDocumentIds: ['doc_01J', 'doc_02J'],
      isEnabled: false,
    });
  });

  it('stores an empty or blank description as null (G-16)', () => {
    expect(createAgentProfileInputSchema.parse({ ...required, description: '' }).description).toBeNull();
    expect(createAgentProfileInputSchema.parse({ ...required, description: '  ' }).description).toBeNull();
  });

  it('accepts explicit nulls for the preferred tool and model', () => {
    const parsed = createAgentProfileInputSchema.parse({ ...required, preferredToolId: null, preferredModelId: null });
    expect(parsed).toMatchObject({ preferredToolId: null, preferredModelId: null });
  });

  it('accepts lengths at the limits, counted after trimming', () => {
    expect(
      ok(createAgentProfileInputSchema, {
        name: ` ${'a'.repeat(100)} `,
        description: ` ${'a'.repeat(1000)} `,
        role: ` ${'a'.repeat(80)} `,
        instructions: ` ${'a'.repeat(20_000)}\n`,
        capabilities: ids('c', 20),
        projectIds: ids('prj', 50),
        knowledgeDocumentIds: ids('doc', 50),
      }),
    ).toBe(true);
  });

  it.each([
    ['a missing name', { name: undefined }],
    ['a blank name', { name: '   ' }],
    ['a name over 100', { name: 'a'.repeat(101) }],
    ['a description over 1,000', { description: 'a'.repeat(1001) }],
    ['a missing role', { role: undefined }],
    ['a blank role', { role: ' ' }],
    ['a null role', { role: null }],
    ['a role over 80', { role: 'a'.repeat(81) }],
    ['missing instructions', { instructions: undefined }],
    ['blank instructions', { instructions: '\n\t ' }],
    ['null instructions', { instructions: null }],
    ['instructions over 20,000', { instructions: 'a'.repeat(20_001) }],
    ['an empty preferredToolId', { preferredToolId: '' }],
    ['an empty preferredModelId', { preferredModelId: ' ' }],
    ['null capabilities', { capabilities: null }],
    ['duplicate capabilities (G-04)', { capabilities: ['testing', ' testing '] }],
    ['21 capabilities (G-04)', { capabilities: ids('c', 21) }],
    ['a capability over 50 (G-04)', { capabilities: ['a'.repeat(51)] }],
    ['null projectIds', { projectIds: null }],
    ['duplicate projectIds (G-05)', { projectIds: ['prj_1', 'prj_1'] }],
    ['51 projectIds (G-05)', { projectIds: ids('prj', 51) }],
    ['an empty knowledge document ID', { knowledgeDocumentIds: [''] }],
    ['51 knowledgeDocumentIds (G-05)', { knowledgeDocumentIds: ids('doc', 51) }],
    ['a null isEnabled', { isEnabled: null }],
    ['a string isEnabled', { isEnabled: 'true' }],
    ['id', { id: 'agent_1' }],
    ['createdAt', { createdAt: '2026-12-13T10:00:00.000Z' }],
    ['an execution status', { status: 'running' }],
    ['the draft preferredToolIds', { preferredToolIds: ['tool_1'] }],
    ['the draft configuration', { configuration: {} }],
  ])('rejects %s', (_, change) => {
    expect(ok(createAgentProfileInputSchema, { ...required, ...change })).toBe(false);
  });
});

describe('updateAgentProfileInputSchema', () => {
  it('accepts a single field and leaves the rest out', () => {
    expect(updateAgentProfileInputSchema.parse({ isEnabled: false })).toEqual({ isEnabled: false });
  });

  it('replaces arrays as a whole, empty ones included', () => {
    expect(updateAgentProfileInputSchema.parse({ projectIds: [], knowledgeDocumentIds: ['doc_2'], capabilities: [] })).toEqual({
      projectIds: [],
      knowledgeDocumentIds: ['doc_2'],
      capabilities: [],
    });
  });

  it('clears the nullable fields with null or an empty description (G-16)', () => {
    expect(
      updateAgentProfileInputSchema.parse({ description: ' ', preferredToolId: null, preferredModelId: null }),
    ).toEqual({ description: null, preferredToolId: null, preferredModelId: null });
  });

  it.each([
    ['an empty body', {}],
    ['a null name', { name: null }],
    ['a blank role', { role: '  ' }],
    ['null instructions', { instructions: null }],
    ['null capabilities', { capabilities: null }],
    ['null projectIds', { projectIds: null }],
    ['null knowledgeDocumentIds', { knowledgeDocumentIds: null }],
    ['a null isEnabled', { isEnabled: null }],
    ['id', { id: 'agent_1', name: 'X' }],
    ['updatedAt', { updatedAt: '2026-12-13T10:00:00.000Z' }],
    ['an unknown field', { status: 'running' }],
  ])('rejects %s', (_, body) => {
    expect(ok(updateAgentProfileInputSchema, body)).toBe(false);
  });
});

describe('duplicateAgentProfileInputSchema (contract §8.6)', () => {
  it('treats an omitted body as {}: the server picks the copy name', () => {
    expect(duplicateAgentProfileInputSchema.parse(undefined)).toEqual({});
    expect(duplicateAgentProfileInputSchema.parse({})).toEqual({});
  });

  it('accepts and trims a name', () => {
    expect(duplicateAgentProfileInputSchema.parse({ name: ' Code Reviewer — Copy ' })).toEqual({
      name: 'Code Reviewer — Copy',
    });
  });

  it.each([
    ['a null body', null],
    ['a blank name', { name: '  ' }],
    ['a null name', { name: null }],
    ['a name over 100', { name: 'a'.repeat(101) }],
    ['any other field', { name: 'Copy', isEnabled: false }],
  ])('rejects %s', (_, body) => {
    expect(ok(duplicateAgentProfileInputSchema, body)).toBe(false);
  });
});

describe('listAgentProfilesQuerySchema (contract §8.6)', () => {
  it('defaults: page 1, size 20, updatedAt desc (G-03), no filters', () => {
    expect(listAgentProfilesQuerySchema.parse({})).toEqual({
      page: 1,
      pageSize: 20,
      sortBy: 'updatedAt',
      sortOrder: 'desc',
    });
  });

  it('parses every documented parameter', () => {
    expect(
      listAgentProfilesQuerySchema.parse({
        page: '2',
        pageSize: '50',
        q: '  review ',
        isEnabled: 'false',
        role: ' reviewer ',
        sortBy: 'name',
        sortOrder: 'asc',
      }),
    ).toEqual({
      page: 2,
      pageSize: 50,
      q: 'review',
      isEnabled: false,
      role: 'reviewer',
      sortBy: 'name',
      sortOrder: 'asc',
    });
  });

  it.each(AGENT_PROFILE_SORT_FIELDS)('accepts sortBy=%s', (sortBy) => {
    expect(listAgentProfilesQuerySchema.parse({ sortBy }).sortBy).toBe(sortBy);
  });

  it('treats an empty or blank q as not given (G-17)', () => {
    expect(listAgentProfilesQuerySchema.parse({ q: '' }).q).toBeUndefined();
    expect(listAgentProfilesQuerySchema.parse({ q: '  ' }).q).toBeUndefined();
  });

  it.each([
    ['isEnabled=1 (G-11)', { isEnabled: '1' }],
    ['isEnabled=yes (G-11)', { isEnabled: 'yes' }],
    ['an empty isEnabled', { isEnabled: '' }],
    ['a blank role', { role: '  ' }],
    ['a role over 80', { role: 'a'.repeat(81) }],
    ['repeated role', { role: ['reviewer', 'planner'] }],
    ['q over 200 (G-17)', { q: 'a'.repeat(201) }],
    ['sortBy outside the allow-list', { sortBy: 'role' }],
    ['a bad sortOrder', { sortOrder: 'up' }],
    ['a bad page', { page: '0' }],
    ['a page size over 100', { pageSize: '101' }],
    ['a projectId filter (not in v1)', { projectId: 'prj_1' }],
    ['a status filter (no execution state)', { status: 'running' }],
  ])('rejects %s', (_, query) => {
    expect(ok(listAgentProfilesQuerySchema, query)).toBe(false);
  });
});

describe('agentProfileIdParamsSchema', () => {
  it('accepts any non-empty opaque ID (ADR-001)', () => {
    expect(agentProfileIdParamsSchema.parse({ profileId: 'not-a-uuid' })).toEqual({ profileId: 'not-a-uuid' });
  });

  it('rejects an empty ID and unknown params', () => {
    expect(ok(agentProfileIdParamsSchema, { profileId: '' })).toBe(false);
    expect(ok(agentProfileIdParamsSchema, { profileId: 'a1', agentId: 'a1' })).toBe(false);
  });
});

describe('agent profile response envelopes', () => {
  it('wraps one profile in { data }', () => {
    expect(ok(agentProfileResponseSchema, { data: profile })).toBe(true);
    expect(ok(agentProfileResponseSchema, profile)).toBe(false);
  });

  it('wraps a page in { data, meta }', () => {
    const page = { data: [profile], meta: { page: 1, pageSize: 20, totalItems: 1, totalPages: 1 } };
    expect(agentProfileListResponseSchema.parse(page)).toEqual(page);
    expect(ok(agentProfileListResponseSchema, { data: [profile] })).toBe(false);
  });
});
