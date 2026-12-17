// Knowledge endpoints (contract §7.7, §8.7, G-03, G-06, G-07, G-09, G-17)
// against the `_test` database, through the real app with an injected actor.
import {
  errorResponseSchema,
  knowledgeDocumentListResponseSchema,
  knowledgeDocumentResponseSchema,
} from '@devpilot/contracts';
import { createDbClient } from '@devpilot/database';
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';

import { createActor } from '../src/auth/actor.js';

import { createTestApp, TEST_DATABASE_URL } from './helpers.js';

// This file's own actors: no other test file sees their rows.
const OWNER = 'c0d50000-0000-4000-8000-000000000001';
const OTHER_OWNER = 'c0d50000-0000-4000-8000-000000000002';
const UNKNOWN_ID = 'c0d50000-0000-4000-8000-0000000000ff';

const actorAdapter = (id) => ({ authenticate: async () => createActor(id) });

describe.skipIf(!TEST_DATABASE_URL)('Knowledge API', () => {
  const db = TEST_DATABASE_URL ? createDbClient({ connectionString: TEST_DATABASE_URL }) : undefined;
  let app;

  // Documents first: they reference projects through a RESTRICT foreign key.
  const cleanUp = async () => {
    const owners = { ownerId: { in: [OWNER, OTHER_OWNER] } };
    await db.knowledgeDocument.deleteMany({ where: owners });
    await db.project.deleteMany({ where: owners });
  };

  beforeEach(async () => {
    await cleanUp();
    app = await createTestApp({ authAdapter: actorAdapter(OWNER) });
  });
  afterEach(() => app?.close());
  afterAll(async () => {
    await cleanUp();
    await db?.$disconnect();
  });

  const call = (method, url, payload) =>
    app.inject({ method, url: `/api/v1${url}`, ...(payload === undefined ? {} : { payload }) });

  /** Asserts the status and the contract schema of the body, and returns the body. */
  function expectResponse(response, statusCode, schema) {
    expect(response.statusCode, response.body).toBe(statusCode);
    const body = response.json();
    expect(schema.safeParse(body).success, response.body).toBe(true);
    return body;
  }

  function expectError(response, statusCode, code) {
    const body = expectResponse(response, statusCode, errorResponseSchema);
    expect(body.error.code).toBe(code);
    return body.error;
  }

  const minimal = (overrides = {}) => ({ title: 'Doc', category: 'notes', content: '# Notes', ...overrides });

  async function createDocument(payload = minimal()) {
    return expectResponse(await call('POST', '/knowledge', payload), 201, knowledgeDocumentResponseSchema).data;
  }

  const count = () => db.knowledgeDocument.count({ where: { ownerId: OWNER } });
  const createProject = (data = {}) => db.project.create({ data: { ownerId: OWNER, name: 'Project', ...data } });
  const archiveProject = (project) =>
    db.project.update({ where: { id: project.id }, data: { status: 'archived', archivedAt: new Date() } });
  const foreignDocument = () =>
    db.knowledgeDocument.create({
      data: { ownerId: OTHER_OWNER, title: 'Theirs', category: 'notes', content: 'Secret login notes' },
    });

  describe('POST /knowledge', () => {
    it('creates a global document with defaults; scope is derived', async () => {
      const document = await createDocument(minimal({ title: '  Coding rules  ', content: '  ## JS\nUse ESM.  ' }));
      expect(document).toEqual({
        id: expect.any(String),
        projectId: null,
        scope: 'global',
        title: 'Coding rules',
        category: 'notes',
        content: '## JS\nUse ESM.',
        tags: [],
        createdAt: expect.any(String),
        updatedAt: expect.any(String),
        archivedAt: null,
      });
      expect((await db.knowledgeDocument.findUnique({ where: { id: document.id } })).ownerId).toBe(OWNER);
    });

    it('creates a project document with tags; Markdown is stored as source text', async () => {
      const project = await createProject();
      const content = '<script>alert(1)</script>\n\n**bold**';
      const document = await createDocument(
        minimal({ projectId: project.id, category: 'architecture', content, tags: [' api ', 'db'] }),
      );
      expect(document).toMatchObject({
        projectId: project.id,
        scope: 'project',
        category: 'architecture',
        content,
        tags: ['api', 'db'],
      });
    });

    it('accepts content of exactly 100,000 characters', async () => {
      const document = await createDocument(minimal({ content: 'x'.repeat(100_000) }));
      expect(document.content).toHaveLength(100_000);
    });

    it.each([
      ['an unknown project', () => UNKNOWN_ID],
      ['a malformed project ID', () => 'not-a-uuid'],
      ["another owner's project", async () => (await db.project.create({ data: { ownerId: OTHER_OWNER, name: 'X' } })).id],
    ])('answers 404 PROJECT_NOT_FOUND for %s', async (_case, projectId) => {
      expectError(await call('POST', '/knowledge', minimal({ projectId: await projectId() })), 404, 'PROJECT_NOT_FOUND');
      expect(await count()).toBe(0);
    });

    it('answers 422 PROJECT_ARCHIVED for an archived project', async () => {
      const project = await archiveProject(await createProject());
      expectError(await call('POST', '/knowledge', minimal({ projectId: project.id })), 422, 'PROJECT_ARCHIVED');
      expect(await count()).toBe(0);
    });

    it('waits for a concurrent project archive and then answers 422 PROJECT_ARCHIVED', async () => {
      const project = await createProject();
      let pending;
      await db.$transaction(async (tx) => {
        // The archive holds the project row; the create must wait for it.
        await tx.project.update({ where: { id: project.id }, data: { status: 'archived', archivedAt: new Date() } });
        pending = call('POST', '/knowledge', minimal({ projectId: project.id }));
        await new Promise((resolve) => {
          setTimeout(resolve, 300);
        });
      });
      expectError(await pending, 422, 'PROJECT_ARCHIVED');
      expect(await count()).toBe(0);
    });

    it.each([
      ['a missing title', { category: 'notes', content: 'x' }],
      ['a whitespace-only title', minimal({ title: '   ' })],
      ['a title over 200 characters', minimal({ title: 'x'.repeat(201) })],
      ['a missing category', { title: 'T', content: 'x' }],
      ['an unknown category', minimal({ category: 'wiki' })],
      ['missing content', { title: 'T', category: 'notes' }],
      ['whitespace-only content', minimal({ content: ' \n ' })],
      ['content over 100,000 characters', minimal({ content: 'x'.repeat(100_001) })],
      ['a scope from the client', minimal({ scope: 'global' })],
      ['duplicate tags', minimal({ tags: ['a', ' a '] })],
      ['a timestamp', minimal({ archivedAt: null })],
    ])('rejects %s with 400 VALIDATION_ERROR', async (_case, payload) => {
      expectError(await call('POST', '/knowledge', payload), 400, 'VALIDATION_ERROR');
      expect(await count()).toBe(0);
    });
  });

  describe('GET /knowledge/:documentId', () => {
    it('returns the document, archived ones too (G-06)', async () => {
      const document = await createDocument();
      const read = await call('GET', `/knowledge/${document.id}`);
      expect(expectResponse(read, 200, knowledgeDocumentResponseSchema).data).toEqual(document);
      const archived = expectResponse(
        await call('POST', `/knowledge/${document.id}/archive`),
        200,
        knowledgeDocumentResponseSchema,
      ).data;
      const again = await call('GET', `/knowledge/${document.id}`);
      expect(expectResponse(again, 200, knowledgeDocumentResponseSchema).data).toEqual(archived);
    });

    it.each([
      ['an unknown ID', UNKNOWN_ID],
      ['a malformed ID', 'not-a-uuid'],
    ])('answers 404 RESOURCE_NOT_FOUND for %s', async (_case, id) => {
      expectError(await call('GET', `/knowledge/${id}`), 404, 'RESOURCE_NOT_FOUND');
    });

    it("answers 404 for another owner's document, on every route", async () => {
      const foreign = await foreignDocument();
      expectError(await call('GET', `/knowledge/${foreign.id}`), 404, 'RESOURCE_NOT_FOUND');
      expectError(await call('PATCH', `/knowledge/${foreign.id}`, { title: 'Mine' }), 404, 'RESOURCE_NOT_FOUND');
      expectError(await call('POST', `/knowledge/${foreign.id}/archive`), 404, 'RESOURCE_NOT_FOUND');
      expect(await db.knowledgeDocument.findUnique({ where: { id: foreign.id } })).toMatchObject({
        title: 'Theirs',
        archivedAt: null,
      });
    });
  });

  describe('GET /knowledge', () => {
    const list = async (query = '') =>
      expectResponse(await call('GET', `/knowledge${query}`), 200, knowledgeDocumentListResponseSchema);
    const titles = async (query) => (await list(query)).data.map((document) => document.title);

    /** Fixed `updatedAt`, so the default order does not depend on request timing. */
    async function touch(document, minute) {
      await db.knowledgeDocument.update({
        where: { id: document.id },
        data: { updatedAt: new Date(`2026-12-01T10:${String(minute).padStart(2, '0')}:00.000Z`) },
      });
    }

    async function seedList() {
      const project = await createProject({ name: 'Website' });
      const documents = {
        a: await createDocument(minimal({ title: 'Alpha', projectId: project.id, category: 'architecture' })),
        b: await createDocument(minimal({ title: 'Beta', category: 'coding_rules', content: 'Validate the LOGIN form' })),
        c: await createDocument(minimal({ title: 'Gamma login', projectId: project.id, category: 'coding_rules' })),
        d: await createDocument(minimal({ title: 'Delta', category: 'notes' })),
        e: await createDocument(minimal({ title: 'Archived login', projectId: project.id, category: 'coding_rules' })),
      };
      await call('POST', `/knowledge/${documents.e.id}/archive`);
      for (const [key, minute] of [['a', 1], ['b', 2], ['c', 3], ['d', 4], ['e', 5]]) await touch(documents[key], minute);
      await foreignDocument();
      return { project, documents };
    }

    it('lists non-archived documents of the actor, most recently updated first (G-03, G-06)', async () => {
      await seedList();
      const body = await list();
      expect(body.data.map((document) => document.title)).toEqual(['Delta', 'Gamma login', 'Beta', 'Alpha']);
      expect(body.meta).toEqual({ page: 1, pageSize: 20, totalItems: 4, totalPages: 1 });
    });

    it('omitted projectId lists everything, projectId=null global only, an ID one project (G-09)', async () => {
      const { project } = await seedList();
      expect(await titles('')).toEqual(['Delta', 'Gamma login', 'Beta', 'Alpha']);
      expect(await titles('?projectId=null')).toEqual(['Delta', 'Beta']);
      expect(await titles(`?projectId=${project.id}`)).toEqual(['Gamma login', 'Alpha']);
      const scopes = (await list('?projectId=null')).data.map((document) => document.scope);
      expect(scopes).toEqual(['global', 'global']);
    });

    it("lists the documents of an archived project, and answers 404 PROJECT_NOT_FOUND for one that isn't the actor's", async () => {
      const { project } = await seedList();
      await archiveProject(project);
      expect(await titles(`?projectId=${project.id}`)).toEqual(['Gamma login', 'Alpha']);

      const foreign = await db.project.create({ data: { ownerId: OTHER_OWNER, name: 'Theirs' } });
      for (const projectId of [UNKNOWN_ID, 'not-a-uuid', foreign.id]) {
        expectError(await call('GET', `/knowledge?projectId=${projectId}`), 404, 'PROJECT_NOT_FOUND');
      }
    });

    it('filters by category, combined with the scope (AND)', async () => {
      const { project } = await seedList();
      expect(await titles('?category=coding_rules')).toEqual(['Gamma login', 'Beta']);
      expect(await titles('?category=coding_rules&projectId=null')).toEqual(['Beta']);
      expect(await titles(`?category=coding_rules&projectId=${project.id}`)).toEqual(['Gamma login']);
      expect(await titles('?category=prompt')).toEqual([]);
    });

    it('matches q against title or content, case-insensitively, after trimming (G-17)', async () => {
      await seedList();
      expect(await titles('?q=%20Login%20')).toEqual(['Gamma login', 'Beta']);
      expect(await titles('?q=login&projectId=null&category=coding_rules')).toEqual(['Beta']);
      expect(await titles('?q=%20%20')).toHaveLength(4);
    });

    it('sorts by title and createdAt in both orders', async () => {
      await seedList();
      expect(await titles('?sortBy=title&sortOrder=asc')).toEqual(['Alpha', 'Beta', 'Delta', 'Gamma login']);
      expect(await titles('?sortBy=title&sortOrder=desc')).toEqual(['Gamma login', 'Delta', 'Beta', 'Alpha']);
      expect(await titles('?sortBy=createdAt&sortOrder=asc')).toEqual(['Alpha', 'Beta', 'Gamma login', 'Delta']);
    });

    it('pages through equal sort values without overlaps or gaps', async () => {
      const ids = [];
      for (let index = 0; index < 5; index += 1) ids.push((await createDocument(minimal({ title: `Tie ${index}` }))).id);
      await db.knowledgeDocument.updateMany({
        where: { id: { in: ids } },
        data: { updatedAt: new Date('2026-12-01T10:00:00.000Z') },
      });

      const seen = [];
      for (const page of [1, 2, 3]) {
        const body = await list(`?page=${page}&pageSize=2`);
        expect(body.meta).toEqual({ page, pageSize: 2, totalItems: 5, totalPages: 3 });
        seen.push(...body.data.map((document) => document.id));
      }
      expect(seen).toEqual(ids.toSorted().toReversed());
      expect((await list('?page=4&pageSize=2')).data).toEqual([]);
    });

    it('answers an empty page with totalPages 0 when nothing matches', async () => {
      expect((await list()).meta).toEqual({ page: 1, pageSize: 20, totalItems: 0, totalPages: 0 });
    });

    it.each([
      '?category=wiki',
      '?sortBy=category',
      '?sortOrder=up',
      '?pageSize=101',
      '?page=0',
      `?q=${'x'.repeat(201)}`,
      '?scope=global',
      '?archived=true',
    ])('rejects %s with 400 VALIDATION_ERROR', async (query) => {
      expectError(await call('GET', `/knowledge${query}`), 400, 'VALIDATION_ERROR');
    });
  });

  describe('PATCH /knowledge/:documentId', () => {
    it('updates only the given fields, replaces tags and returns the latest representation', async () => {
      const document = await createDocument(minimal({ title: 'Before', content: 'Keep', tags: ['a', 'b'] }));
      await db.knowledgeDocument.update({
        where: { id: document.id },
        data: { updatedAt: new Date('2026-12-01T10:00:00.000Z') },
      });
      const body = expectResponse(
        await call('PATCH', `/knowledge/${document.id}`, { title: ' After ', tags: ['c'], category: 'prompt' }),
        200,
        knowledgeDocumentResponseSchema,
      );
      expect(body.data).toMatchObject({
        title: 'After',
        content: 'Keep',
        tags: ['c'],
        category: 'prompt',
        scope: 'global',
        createdAt: document.createdAt,
      });
      expect(Date.parse(body.data.updatedAt)).toBeGreaterThan(Date.parse('2026-12-01T10:00:00.000Z'));
    });

    it('moves a document between a project and the global documents; scope follows', async () => {
      const project = await createProject();
      const document = await createDocument();
      const moved = expectResponse(
        await call('PATCH', `/knowledge/${document.id}`, { projectId: project.id }),
        200,
        knowledgeDocumentResponseSchema,
      ).data;
      expect(moved).toMatchObject({ projectId: project.id, scope: 'project' });

      const back = expectResponse(
        await call('PATCH', `/knowledge/${document.id}`, { projectId: null }),
        200,
        knowledgeDocumentResponseSchema,
      ).data;
      expect(back).toMatchObject({ projectId: null, scope: 'global' });
    });

    it('edits a document whose project is archived since, as long as projectId does not change', async () => {
      const project = await createProject();
      const document = await createDocument(minimal({ projectId: project.id }));
      await archiveProject(project);
      const body = expectResponse(
        await call('PATCH', `/knowledge/${document.id}`, { projectId: project.id, title: 'Renamed' }),
        200,
        knowledgeDocumentResponseSchema,
      );
      expect(body.data).toMatchObject({ projectId: project.id, title: 'Renamed' });
    });

    it('answers 404 PROJECT_NOT_FOUND or 422 PROJECT_ARCHIVED for a new project reference', async () => {
      const document = await createDocument(minimal({ title: 'T' }));
      const archived = await archiveProject(await createProject({ name: 'Archived' }));
      expectError(await call('PATCH', `/knowledge/${document.id}`, { projectId: UNKNOWN_ID }), 404, 'PROJECT_NOT_FOUND');
      expectError(await call('PATCH', `/knowledge/${document.id}`, { projectId: 'x' }), 404, 'PROJECT_NOT_FOUND');
      expectError(
        await call('PATCH', `/knowledge/${document.id}`, { projectId: archived.id, title: 'No' }),
        422,
        'PROJECT_ARCHIVED',
      );
      expect(await db.knowledgeDocument.findUnique({ where: { id: document.id } })).toMatchObject({
        projectId: null,
        title: 'T',
      });
    });

    it.each([
      ['an empty body', {}],
      ['a scope', { scope: 'project' }],
      ['a timestamp', { archivedAt: null }],
      ['a null title', { title: null }],
      ['a null category', { category: null }],
      ['whitespace-only content', { content: '   ' }],
      ['null tags', { tags: null }],
    ])('rejects %s with 400 VALIDATION_ERROR', async (_case, payload) => {
      const document = await createDocument();
      expectError(await call('PATCH', `/knowledge/${document.id}`, payload), 400, 'VALIDATION_ERROR');
    });

    it('answers 409 ALREADY_ARCHIVED for an archived document (G-07) and changes nothing', async () => {
      const document = await createDocument(minimal({ title: 'T' }));
      await call('POST', `/knowledge/${document.id}/archive`);
      expectError(await call('PATCH', `/knowledge/${document.id}`, { title: 'Changed' }), 409, 'ALREADY_ARCHIVED');
      expect((await db.knowledgeDocument.findUnique({ where: { id: document.id } })).title).toBe('T');
    });

    it('answers 404 for an unknown or malformed ID', async () => {
      expectError(await call('PATCH', `/knowledge/${UNKNOWN_ID}`, { title: 'X' }), 404, 'RESOURCE_NOT_FOUND');
      expectError(await call('PATCH', '/knowledge/nope', { title: 'X' }), 404, 'RESOURCE_NOT_FOUND');
    });
  });

  describe('POST /knowledge/:documentId/archive', () => {
    it('archives, then refuses to archive again without touching timestamps', async () => {
      const document = await createDocument();
      const archived = expectResponse(
        await call('POST', `/knowledge/${document.id}/archive`),
        200,
        knowledgeDocumentResponseSchema,
      ).data;
      expect(archived).toMatchObject({ id: document.id, archivedAt: expect.any(String) });

      expectError(await call('POST', `/knowledge/${document.id}/archive`), 409, 'ALREADY_ARCHIVED');
      const stored = await db.knowledgeDocument.findUnique({ where: { id: document.id } });
      expect(stored.archivedAt.toISOString()).toBe(archived.archivedAt);
      expect(stored.updatedAt.toISOString()).toBe(archived.updatedAt);
    });

    it('archives a document of an archived project and keeps the row (no delete)', async () => {
      const project = await createProject();
      const document = await createDocument(minimal({ projectId: project.id }));
      await archiveProject(project);
      expectResponse(await call('POST', `/knowledge/${document.id}/archive`), 200, knowledgeDocumentResponseSchema);
      expect(await count()).toBe(1);
    });

    it('answers 404 for an unknown or malformed ID', async () => {
      expectError(await call('POST', `/knowledge/${UNKNOWN_ID}/archive`), 404, 'RESOURCE_NOT_FOUND');
      expectError(await call('POST', '/knowledge/x/archive'), 404, 'RESOURCE_NOT_FOUND');
    });
  });

  describe('scope across the lists (contract §7.7, G-09)', () => {
    const listIds = async (query) =>
      expectResponse(await call('GET', `/knowledge${query}`), 200, knowledgeDocumentListResponseSchema).data;
    const ids = (documents) => documents.map((document) => document.id).toSorted();

    it('lists a document in exactly the lists of its scope, and scope always follows projectId', async () => {
      const website = await createProject({ name: 'Website' });
      const mobile = await createProject({ name: 'Mobile' });
      const global = await createDocument(minimal({ title: 'Rules' }));
      const web = await createDocument(minimal({ title: 'Web spec', projectId: website.id }));
      const mobileSpec = await createDocument(minimal({ title: 'App spec', projectId: mobile.id }));

      const all = await listIds('');
      expect(ids(all)).toEqual(ids([global, web, mobileSpec]));
      for (const document of all) {
        expect(document.scope).toBe(document.projectId === null ? 'global' : 'project');
      }
      expect(ids(await listIds('?projectId=null'))).toEqual([global.id]);
      expect(ids(await listIds(`?projectId=${website.id}`))).toEqual([web.id]);
      expect(ids(await listIds(`?projectId=${mobile.id}`))).toEqual([mobileSpec.id]);
    });

    it('moves a document between the lists when its project changes', async () => {
      const website = await createProject({ name: 'Website' });
      const mobile = await createProject({ name: 'Mobile' });
      const document = await createDocument(minimal({ projectId: website.id }));

      await call('PATCH', `/knowledge/${document.id}`, { projectId: mobile.id });
      expect(ids(await listIds(`?projectId=${website.id}`))).toEqual([]);
      expect(ids(await listIds(`?projectId=${mobile.id}`))).toEqual([document.id]);

      await call('PATCH', `/knowledge/${document.id}`, { projectId: null });
      expect(ids(await listIds(`?projectId=${mobile.id}`))).toEqual([]);
      const [moved] = await listIds('?projectId=null');
      expect(moved).toMatchObject({ id: document.id, projectId: null, scope: 'global' });
    });

    it('keeps the project scope when the project is archived: the document never leaks into the global list', async () => {
      const project = await createProject();
      const document = await createDocument(minimal({ projectId: project.id }));
      await archiveProject(project);

      expect(await listIds('?projectId=null')).toEqual([]);
      const [listed] = await listIds('');
      expect(listed).toMatchObject({ id: document.id, projectId: project.id, scope: 'project' });
      const read = expectResponse(await call('GET', `/knowledge/${document.id}`), 200, knowledgeDocumentResponseSchema);
      expect(read.data.scope).toBe('project');
    });

    it("never lists another owner's global or project documents, in any scope", async () => {
      const foreignProject = await db.project.create({ data: { ownerId: OTHER_OWNER, name: 'Theirs' } });
      await foreignDocument();
      await db.knowledgeDocument.create({
        data: { ownerId: OTHER_OWNER, projectId: foreignProject.id, title: 'Their spec', category: 'notes', content: 'x' },
      });
      const mine = await createDocument();

      expect(ids(await listIds(''))).toEqual([mine.id]);
      expect(ids(await listIds('?projectId=null'))).toEqual([mine.id]);
      expect(ids(await listIds('?q=Their'))).toEqual([]);
      expect(ids(await listIds('?q=Secret'))).toEqual([]);
    });
  });

  it('has no delete endpoint (contract §8.7)', async () => {
    const document = await createDocument();
    expectError(await call('DELETE', `/knowledge/${document.id}`), 404, 'RESOURCE_NOT_FOUND');
    expect(await count()).toBe(1);
  });

  it('requires an authenticated actor', async () => {
    const anonymous = await createTestApp({ authAdapter: { authenticate: async () => null } });
    try {
      for (const [method, url, payload] of [
        ['GET', '/knowledge'],
        ['POST', '/knowledge', minimal()],
        ['GET', `/knowledge/${UNKNOWN_ID}`],
        ['PATCH', `/knowledge/${UNKNOWN_ID}`, { title: 'X' }],
        ['POST', `/knowledge/${UNKNOWN_ID}/archive`],
      ]) {
        const response = await anonymous.inject({ method, url: `/api/v1${url}`, ...(payload ? { payload } : {}) });
        expectError(response, 401, 'UNAUTHORIZED');
      }
    } finally {
      await anonymous.close();
    }
  });
});
