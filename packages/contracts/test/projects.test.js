import { describe, expect, it } from 'vitest';

import {
  createProjectInputSchema,
  listProjectsQuerySchema,
  projectIdParamsSchema,
  projectListResponseSchema,
  projectResponseSchema,
  projectSchema,
  stringArrayInputSchema,
  updateProjectInputSchema,
} from '../src/index.js';

const ok = (schema, value) => schema.safeParse(value).success;

const project = {
  id: 'prj_01J',
  name: 'DevPilot',
  description: 'Personal AI Development Workspace',
  status: 'active',
  techStack: ['Next.js', 'React', 'Node.js'],
  repositoryUrl: 'https://github.com/example/devpilot',
  localPath: '/srv/projects/devpilot',
  instructions: 'Project-specific development context.',
  createdAt: '2026-12-13T10:00:00.000Z',
  updatedAt: '2026-12-13T10:00:00.000Z',
  archivedAt: null,
};

describe('projectSchema (contract §7.1)', () => {
  it('accepts the contract example', () => {
    expect(projectSchema.parse(project)).toEqual(project);
  });

  it('accepts an archived project with archivedAt', () => {
    expect(ok(projectSchema, { ...project, status: 'archived', archivedAt: '2026-12-14T09:00:00.000Z' })).toBe(true);
  });

  it.each([
    ['archived without archivedAt', { status: 'archived', archivedAt: null }],
    ['active with archivedAt', { archivedAt: '2026-12-14T09:00:00.000Z' }],
  ])('rejects %s', (_, change) => {
    expect(ok(projectSchema, { ...project, ...change })).toBe(false);
  });

  it.each(Object.keys(project))('requires %s', (key) => {
    const rest = Object.fromEntries(Object.entries(project).filter(([name]) => name !== key));
    expect(ok(projectSchema, rest)).toBe(false);
  });

  it.each(['description', 'repositoryUrl', 'localPath', 'instructions', 'archivedAt'])('allows null %s', (key) => {
    const value = key === 'archivedAt' ? project : { ...project, [key]: null };
    expect(ok(projectSchema, value)).toBe(true);
  });

  it.each(['name', 'techStack', 'createdAt', 'updatedAt', 'status'])('rejects null %s', (key) => {
    expect(ok(projectSchema, { ...project, [key]: null })).toBe(false);
  });

  it.each([
    ['leaked ownerId', { ownerId: 'u1' }],
    ['unknown status', { status: 'deleted' }],
    ['offset datetime', { createdAt: '2026-12-13T10:00:00+02:00' }],
    ['date-only timestamp', { updatedAt: '2026-12-13' }],
    ['relative localPath', { localPath: 'projects/devpilot' }],
    ['empty localPath', { localPath: '' }],
    ['non-HTTP URL', { repositoryUrl: 'ftp://example.com/repo' }],
  ])('rejects %s', (_, change) => {
    expect(ok(projectSchema, { ...project, ...change })).toBe(false);
  });

  it('wraps in the success and list envelopes', () => {
    expect(ok(projectResponseSchema, { data: project })).toBe(true);
    expect(ok(projectResponseSchema, project)).toBe(false);
    const meta = { page: 1, pageSize: 20, totalItems: 1, totalPages: 1 };
    expect(ok(projectListResponseSchema, { data: [project], meta })).toBe(true);
    expect(ok(projectListResponseSchema, { data: [project] })).toBe(false);
  });
});

describe('createProjectInputSchema', () => {
  it('requires only name and fills defaults', () => {
    expect(createProjectInputSchema.parse({ name: 'DevPilot' })).toEqual({
      name: 'DevPilot',
      description: null,
      techStack: [],
      repositoryUrl: null,
      localPath: null,
      instructions: null,
    });
  });

  it('trims strings and array items', () => {
    const parsed = createProjectInputSchema.parse({
      name: '  DevPilot  ',
      description: ' A workspace ',
      techStack: [' Next.js ', 'Fastify'],
      repositoryUrl: ' https://github.com/example/devpilot ',
      localPath: ' /srv/projects/devpilot ',
      instructions: '\nUse ESM.\n',
    });
    expect(parsed).toEqual({
      name: 'DevPilot',
      description: 'A workspace',
      techStack: ['Next.js', 'Fastify'],
      repositoryUrl: 'https://github.com/example/devpilot',
      localPath: '/srv/projects/devpilot',
      instructions: 'Use ESM.',
    });
  });

  it.each(['description', 'repositoryUrl', 'localPath', 'instructions'])('stores an empty or blank %s as null (G-16)', (key) => {
    expect(createProjectInputSchema.parse({ name: 'P', [key]: '' })[key]).toBeNull();
    expect(createProjectInputSchema.parse({ name: 'P', [key]: '   ' })[key]).toBeNull();
    expect(createProjectInputSchema.parse({ name: 'P', [key]: null })[key]).toBeNull();
  });

  it('requires name', () => {
    expect(ok(createProjectInputSchema, { description: 'No name' })).toBe(false);
  });

  it('counts lengths after trimming', () => {
    expect(ok(createProjectInputSchema, { name: ` ${'a'.repeat(100)} ` })).toBe(true);
  });

  it.each([
    ['empty name', { name: '' }],
    ['whitespace-only name', { name: '   ' }],
    ['null name', { name: null }],
    ['name over 100', { name: 'a'.repeat(101) }],
    ['description over 2,000', { description: 'a'.repeat(2001) }],
    ['instructions over 20,000 (G-17)', { instructions: 'a'.repeat(20001) }],
    ['repositoryUrl over 2,048 (G-17)', { repositoryUrl: `https://example.com/${'a'.repeat(2030)}` }],
    ['non-URL repositoryUrl', { repositoryUrl: 'github.com/example' }],
    ['ftp repositoryUrl', { repositoryUrl: 'ftp://example.com/repo' }],
    ['javascript: repositoryUrl', { repositoryUrl: 'javascript:alert(1)' }],
    ['relative localPath', { localPath: 'projects/devpilot' }],
    ['localPath with ".."', { localPath: '/srv/../etc' }],
    ['localPath over 1,024', { localPath: `/${'a'.repeat(1024)}` }],
    ['techStack null', { techStack: null }],
    ['techStack string', { techStack: 'React' }],
    ['status', { status: 'archived' }],
    ['id', { id: 'prj_1' }],
    ['createdAt', { createdAt: '2026-12-13T10:00:00.000Z' }],
    ['archivedAt', { archivedAt: null }],
    ['unknown field', { owner: 'me' }],
  ])('rejects %s', (_, change) => {
    expect(ok(createProjectInputSchema, { name: 'DevPilot', ...change })).toBe(false);
  });

  it('accepts lengths at the limits', () => {
    expect(
      ok(createProjectInputSchema, {
        name: 'a'.repeat(100),
        description: 'a'.repeat(2000),
        instructions: 'a'.repeat(20000),
        repositoryUrl: `https://example.com/${'a'.repeat(2048 - 20)}`,
      }),
    ).toBe(true);
  });

  it('accepts http URLs', () => {
    expect(ok(createProjectInputSchema, { name: 'P', repositoryUrl: 'http://localhost:3000/repo' })).toBe(true);
  });
});

describe('stringArrayInputSchema (G-04)', () => {
  it('accepts 20 unique items of up to 50 characters', () => {
    const items = Array.from({ length: 20 }, (_, i) => `${i}`.padEnd(50, 'x'));
    expect(ok(stringArrayInputSchema, items)).toBe(true);
  });

  it.each([
    ['21 items', Array.from({ length: 21 }, (_, i) => `t${i}`)],
    ['an empty item', ['React', '']],
    ['a blank item', ['React', '  ']],
    ['an item over 50', ['a'.repeat(51)]],
    ['duplicates', ['React', 'React']],
    ['duplicates after trimming', ['React', ' React ']],
    ['a non-string item', ['React', 1]],
  ])('rejects %s', (_, items) => {
    expect(ok(stringArrayInputSchema, items)).toBe(false);
  });
});

describe('updateProjectInputSchema', () => {
  it('accepts a single field and leaves the rest out', () => {
    expect(updateProjectInputSchema.parse({ description: 'New' })).toEqual({ description: 'New' });
  });

  it('accepts explicit null for nullable fields and replaces arrays whole', () => {
    expect(updateProjectInputSchema.parse({ repositoryUrl: null, localPath: '', instructions: '', techStack: [] })).toEqual({
      repositoryUrl: null,
      localPath: null,
      instructions: null,
      techStack: [],
    });
  });

  it.each([
    ['an empty body', {}],
    ['null name', { name: null }],
    ['blank name', { name: '  ' }],
    ['null techStack', { techStack: null }],
    ['status (archive/restore only)', { status: 'archived' }],
    ['archivedAt', { archivedAt: null }],
    ['updatedAt', { updatedAt: '2026-12-13T10:00:00.000Z' }],
    ['id', { id: 'prj_1', name: 'P' }],
  ])('rejects %s', (_, body) => {
    expect(ok(updateProjectInputSchema, body)).toBe(false);
  });
});

describe('listProjectsQuerySchema (contract §8.1)', () => {
  it('defaults: page 1, size 20, active, updatedAt desc (G-03)', () => {
    expect(listProjectsQuerySchema.parse({})).toEqual({
      page: 1,
      pageSize: 20,
      status: 'active',
      sortBy: 'updatedAt',
      sortOrder: 'desc',
    });
  });

  it('parses every documented parameter', () => {
    expect(
      listProjectsQuerySchema.parse({
        page: '2',
        pageSize: '50',
        status: 'all',
        q: '  pilot ',
        sortBy: 'name',
        sortOrder: 'asc',
      }),
    ).toEqual({ page: 2, pageSize: 50, status: 'all', q: 'pilot', sortBy: 'name', sortOrder: 'asc' });
  });

  it.each(['active', 'archived', 'all'])('accepts status=%s', (status) => {
    expect(listProjectsQuerySchema.parse({ status }).status).toBe(status);
  });

  it('treats an empty or blank q as not given', () => {
    expect(listProjectsQuerySchema.parse({ q: '' }).q).toBeUndefined();
    expect(listProjectsQuerySchema.parse({ q: '   ' }).q).toBeUndefined();
  });

  it.each([
    ['unknown status', { status: 'deleted' }],
    ['repeated status', { status: ['active', 'archived'] }],
    ['q over 200 (G-17)', { q: 'a'.repeat(201) }],
    ['repeated q', { q: ['a', 'b'] }],
    ['sortBy outside the allow-list', { sortBy: 'description' }],
    ['sortBy status', { sortBy: 'status' }],
    ['bad sortOrder', { sortOrder: 'up' }],
    ['unknown parameter', { projectId: 'p1' }],
  ])('rejects %s', (_, query) => {
    expect(ok(listProjectsQuerySchema, query)).toBe(false);
  });
});

describe('projectIdParamsSchema', () => {
  it('accepts any non-empty opaque ID (ADR-001)', () => {
    expect(projectIdParamsSchema.parse({ projectId: 'not-a-uuid' })).toEqual({ projectId: 'not-a-uuid' });
  });

  it('rejects an empty ID and unknown params', () => {
    expect(ok(projectIdParamsSchema, { projectId: '' })).toBe(false);
    expect(ok(projectIdParamsSchema, { projectId: 'p1', taskId: 't1' })).toBe(false);
  });
});
