// Agent Profiles endpoints (contract §7.6, §8.6, G-03, G-05, G-08, G-11, G-17, G-20)
// against the `_test` database, through the real app with an injected actor.
import {
  agentProfileListResponseSchema,
  agentProfileResponseSchema,
  errorResponseSchema,
} from '@devpilot/contracts';
import { createDbClient } from '@devpilot/database';
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';

import { createActor } from '../src/auth/actor.js';

import { createTestApp, TEST_DATABASE_URL } from './helpers.js';

// This file's own actors: no other test file sees their rows.
const OWNER = 'a9e50000-0000-4000-8000-000000000001';
const OTHER_OWNER = 'a9e50000-0000-4000-8000-000000000002';
const UNKNOWN_ID = 'a9e50000-0000-4000-8000-0000000000ff';

const actorAdapter = (id) => ({ authenticate: async () => createActor(id) });
const byId = (a, b) => (a < b ? -1 : 1);

describe.skipIf(!TEST_DATABASE_URL)('Agent Profiles API', () => {
  const db = TEST_DATABASE_URL ? createDbClient({ connectionString: TEST_DATABASE_URL }) : undefined;
  let app;

  // Profiles first: their join rows and preferred IDs reference the others through RESTRICT keys.
  const cleanUp = async () => {
    const owners = { ownerId: { in: [OWNER, OTHER_OWNER] } };
    await db.agentProfile.deleteMany({ where: owners });
    await db.knowledgeDocument.deleteMany({ where: owners });
    await db.project.deleteMany({ where: owners });
    await db.aiModel.deleteMany({ where: owners });
    await db.aiProvider.deleteMany({ where: owners });
    await db.aiTool.deleteMany({ where: owners });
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

  const minimal = (overrides = {}) => ({
    name: 'Code Reviewer',
    role: 'reviewer',
    instructions: 'Review the proposed changes.',
    ...overrides,
  });

  async function createProfile(payload = minimal()) {
    return expectResponse(await call('POST', '/agent-profiles', payload), 201, agentProfileResponseSchema).data;
  }

  const count = () => db.agentProfile.count({ where: { ownerId: OWNER } });
  const createTool = (ownerId = OWNER) => db.aiTool.create({ data: { ownerId, name: 'Claude Code', category: 'coding_assistant' } });
  async function createModel(ownerId = OWNER) {
    const provider = await db.aiProvider.create({ data: { ownerId, name: 'Provider' } });
    return db.aiModel.create({ data: { ownerId, providerId: provider.id, name: 'Model' } });
  }
  const createProject = (ownerId = OWNER) => db.project.create({ data: { ownerId, name: 'Project' } });
  const archiveProject = (project) =>
    db.project.update({ where: { id: project.id }, data: { status: 'archived', archivedAt: new Date() } });
  const createDocument = (ownerId = OWNER) =>
    db.knowledgeDocument.create({ data: { ownerId, title: 'Doc', category: 'notes', content: 'x' } });
  const archiveDocument = (document) =>
    db.knowledgeDocument.update({ where: { id: document.id }, data: { archivedAt: new Date() } });

  /** Every kind of reference, all valid. */
  async function references() {
    const [tool, model, p1, p2, d1, d2] = [
      await createTool(),
      await createModel(),
      await createProject(),
      await createProject(),
      await createDocument(),
      await createDocument(),
    ];
    return { tool, model, projects: [p1, p2], documents: [d1, d2] };
  }

  describe('POST /agent-profiles', () => {
    it('creates a profile with defaults (contract §7.6)', async () => {
      const profile = await createProfile(minimal({ name: '  Code Reviewer  ', description: '   ' }));
      expect(profile).toEqual({
        id: expect.any(String),
        name: 'Code Reviewer',
        description: null,
        role: 'reviewer',
        instructions: 'Review the proposed changes.',
        preferredToolId: null,
        preferredModelId: null,
        capabilities: [],
        projectIds: [],
        knowledgeDocumentIds: [],
        isEnabled: true,
        createdAt: expect.any(String),
        updatedAt: expect.any(String),
      });
      expect((await db.agentProfile.findUnique({ where: { id: profile.id } })).ownerId).toBe(OWNER);
    });

    it('stores every reference; ID arrays come back in ascending order', async () => {
      const { tool, model, projects, documents } = await references();
      const projectIds = projects.map((p) => p.id).sort(byId).reverse();
      const knowledgeDocumentIds = documents.map((d) => d.id).sort(byId).reverse();
      const profile = await createProfile(
        minimal({
          preferredToolId: tool.id,
          preferredModelId: model.id,
          capabilities: [' code_review ', 'testing'],
          projectIds,
          knowledgeDocumentIds,
          isEnabled: false,
        }),
      );
      expect(profile).toMatchObject({
        preferredToolId: tool.id,
        preferredModelId: model.id,
        capabilities: ['code_review', 'testing'],
        projectIds: [...projectIds].sort(byId),
        knowledgeDocumentIds: [...knowledgeDocumentIds].sort(byId),
        isEnabled: false,
      });
      const read = await call('GET', `/agent-profiles/${profile.id}`);
      expect(expectResponse(read, 200, agentProfileResponseSchema).data).toEqual(profile);
    });

    it('treats IDs that differ only in case as one reference', async () => {
      const project = await createProject();
      const profile = await createProfile(minimal({ projectIds: [project.id.toUpperCase(), project.id] }));
      expect(profile.projectIds).toEqual([project.id]);
    });

    it('accepts a disabled tool as the preferred tool', async () => {
      const tool = await db.aiTool.update({ where: { id: (await createTool()).id }, data: { isEnabled: false } });
      expect((await createProfile(minimal({ preferredToolId: tool.id }))).preferredToolId).toBe(tool.id);
    });

    it('answers 422 INVALID_REFERENCE listing every bad reference, and writes nothing', async () => {
      const { projects, documents } = await references();
      const archived = await archiveProject(await createProject());
      const archivedDocument = await archiveDocument(await createDocument());
      const foreignTool = await createTool(OTHER_OWNER);
      const foreignDocument = await createDocument(OTHER_OWNER);
      const error = expectError(
        await call(
          'POST',
          '/agent-profiles',
          minimal({
            preferredToolId: foreignTool.id,
            preferredModelId: 'not-a-uuid',
            projectIds: [projects[0].id, UNKNOWN_ID, archived.id],
            knowledgeDocumentIds: [archivedDocument.id, documents[0].id, foreignDocument.id],
          }),
        ),
        422,
        'INVALID_REFERENCE',
      );
      expect(error.details.map(({ field, code }) => [field, code])).toEqual([
        ['preferredToolId', 'not_found'],
        ['preferredModelId', 'not_found'],
        ['projectIds.1', 'not_found'],
        ['projectIds.2', 'archived'],
        ['knowledgeDocumentIds.0', 'archived'],
        ['knowledgeDocumentIds.2', 'not_found'],
      ]);
      expect(await count()).toBe(0);
    });

    it.each([
      ['an unknown model', async () => ({ preferredModelId: UNKNOWN_ID })],
      ["another owner's model", async () => ({ preferredModelId: (await createModel(OTHER_OWNER)).id })],
      ["another owner's project", async () => ({ projectIds: [(await createProject(OTHER_OWNER)).id] })],
      ['a malformed document ID', async () => ({ knowledgeDocumentIds: ['nope'] })],
    ])('answers 422 INVALID_REFERENCE for %s', async (_case, overrides) => {
      expectError(await call('POST', '/agent-profiles', minimal(await overrides())), 422, 'INVALID_REFERENCE');
      expect(await count()).toBe(0);
    });

    it('waits for a concurrent project archive and then answers 422 INVALID_REFERENCE', async () => {
      const project = await createProject();
      let pending;
      await db.$transaction(async (tx) => {
        // The archive holds the project row; the create must wait for it.
        await tx.project.update({ where: { id: project.id }, data: { status: 'archived', archivedAt: new Date() } });
        pending = call('POST', '/agent-profiles', minimal({ projectIds: [project.id] }));
        await new Promise((resolve) => {
          setTimeout(resolve, 300);
        });
      });
      expect(expectError(await pending, 422, 'INVALID_REFERENCE').details[0].code).toBe('archived');
      expect(await count()).toBe(0);
    });

    it.each([
      ['a missing name', { role: 'r', instructions: 'i' }],
      ['a whitespace-only role', minimal({ role: '  ' })],
      ['a name over 100 characters', minimal({ name: 'x'.repeat(101) })],
      ['a role over 80 characters', minimal({ role: 'x'.repeat(81) })],
      ['instructions over 20,000 characters', minimal({ instructions: 'x'.repeat(20_001) })],
      ['a description over 1,000 characters', minimal({ description: 'x'.repeat(1001) })],
      ['duplicate project IDs', minimal({ projectIds: [UNKNOWN_ID, UNKNOWN_ID] })],
      ['51 document IDs', minimal({ knowledgeDocumentIds: Array.from({ length: 51 }, (_, i) => `id-${i}`) })],
      ['duplicate capabilities', minimal({ capabilities: ['a', ' a '] })],
      ['an unknown field', minimal({ status: 'running' })],
      ['a timestamp', minimal({ createdAt: '2026-12-01T00:00:00.000Z' })],
    ])('rejects %s with 400 VALIDATION_ERROR', async (_case, payload) => {
      expectError(await call('POST', '/agent-profiles', payload), 400, 'VALIDATION_ERROR');
      expect(await count()).toBe(0);
    });
  });

  describe('GET /agent-profiles/:profileId', () => {
    it.each([
      ['an unknown ID', UNKNOWN_ID],
      ['a malformed ID', 'not-a-uuid'],
    ])('answers 404 RESOURCE_NOT_FOUND for %s', async (_case, id) => {
      expectError(await call('GET', `/agent-profiles/${id}`), 404, 'RESOURCE_NOT_FOUND');
      expectError(await call('PATCH', `/agent-profiles/${id}`, { name: 'X' }), 404, 'RESOURCE_NOT_FOUND');
      expectError(await call('POST', `/agent-profiles/${id}/duplicate`, {}), 404, 'RESOURCE_NOT_FOUND');
    });

    it("answers 404 for another owner's profile, on every route", async () => {
      const foreign = await db.agentProfile.create({
        data: { ownerId: OTHER_OWNER, name: 'Theirs', role: 'r', instructions: 'secret' },
      });
      expectError(await call('GET', `/agent-profiles/${foreign.id}`), 404, 'RESOURCE_NOT_FOUND');
      expectError(await call('PATCH', `/agent-profiles/${foreign.id}`, { name: 'Mine' }), 404, 'RESOURCE_NOT_FOUND');
      expectError(await call('POST', `/agent-profiles/${foreign.id}/duplicate`), 404, 'RESOURCE_NOT_FOUND');
      expect((await db.agentProfile.findUnique({ where: { id: foreign.id } })).name).toBe('Theirs');
      expect(await count()).toBe(0);
    });
  });

  describe('GET /agent-profiles', () => {
    const list = async (query = '') =>
      expectResponse(await call('GET', `/agent-profiles${query}`), 200, agentProfileListResponseSchema);
    const names = async (query) => (await list(query)).data.map((profile) => profile.name);

    /** Fixed `updatedAt`, so the default order does not depend on request timing. */
    async function seedList() {
      const seeds = [
        ['Alpha', { role: 'reviewer', description: 'Checks the LOGIN flow' }],
        ['Beta', { role: 'Reviewer' }],
        ['Gamma', { role: 'developer', isEnabled: false }],
        ['Delta', { role: 'code reviewer' }],
      ];
      for (const [index, [name, overrides]] of seeds.entries()) {
        const profile = await createProfile(minimal({ name, ...overrides }));
        await db.agentProfile.update({
          where: { id: profile.id },
          data: { updatedAt: new Date(`2026-12-01T10:0${index}:00.000Z`) },
        });
      }
      await db.agentProfile.create({ data: { ownerId: OTHER_OWNER, name: 'Theirs', role: 'reviewer', instructions: 'x' } });
    }

    it("lists the actor's profiles, most recently updated first (G-03)", async () => {
      await seedList();
      const body = await list();
      expect(body.data.map((profile) => profile.name)).toEqual(['Delta', 'Gamma', 'Beta', 'Alpha']);
      expect(body.meta).toEqual({ page: 1, pageSize: 20, totalItems: 4, totalPages: 1 });
    });

    it('role is an exact, case-sensitive match after trimming (G-20)', async () => {
      await seedList();
      expect(await names('?role=reviewer')).toEqual(['Alpha']);
      expect(await names('?role=%20Reviewer%20')).toEqual(['Beta']);
      expect(await names('?role=review')).toEqual([]);
    });

    it('q matches name, role or description, case-insensitively (G-17)', async () => {
      await seedList();
      expect(await names('?q=REVIEW')).toEqual(['Delta', 'Beta', 'Alpha']);
      expect(await names('?q=login')).toEqual(['Alpha']);
      expect(await names('?q=gam')).toEqual(['Gamma']);
    });

    it('filters by isEnabled, combined with the others (AND, G-11)', async () => {
      await seedList();
      expect(await names('?isEnabled=false')).toEqual(['Gamma']);
      expect(await names('?isEnabled=true&q=review&role=Reviewer')).toEqual(['Beta']);
    });

    it('sorts by an allowed field and paginates', async () => {
      await seedList();
      expect(await names('?sortBy=name&sortOrder=asc')).toEqual(['Alpha', 'Beta', 'Delta', 'Gamma']);
      const page = await list('?sortBy=name&sortOrder=asc&page=2&pageSize=3');
      expect(page.data.map((profile) => profile.name)).toEqual(['Gamma']);
      expect(page.meta).toEqual({ page: 2, pageSize: 3, totalItems: 4, totalPages: 2 });
    });

    it.each([
      ['an unknown sort field', '?sortBy=role'],
      ['a non-boolean isEnabled', '?isEnabled=yes'],
      ['an empty role', '?role=%20'],
      ['a role over 80 characters', `?role=${'x'.repeat(81)}`],
      ['an unknown parameter', '?status=running'],
    ])('rejects %s with 400 VALIDATION_ERROR', async (_case, query) => {
      expectError(await call('GET', `/agent-profiles${query}`), 400, 'VALIDATION_ERROR');
    });
  });

  describe('PATCH /agent-profiles/:profileId', () => {
    it('changes only the given fields; arrays are replaced as a whole', async () => {
      const { tool, projects, documents } = await references();
      const profile = await createProfile(
        minimal({
          preferredToolId: tool.id,
          capabilities: ['a', 'b'],
          projectIds: [projects[0].id],
          knowledgeDocumentIds: documents.map((d) => d.id),
        }),
      );
      const updated = expectResponse(
        await call('PATCH', `/agent-profiles/${profile.id}`, {
          description: 'Now described',
          capabilities: ['c'],
          projectIds: [projects[1].id],
        }),
        200,
        agentProfileResponseSchema,
      ).data;
      expect(updated).toEqual({
        ...profile,
        description: 'Now described',
        capabilities: ['c'],
        projectIds: [projects[1].id],
        updatedAt: expect.any(String),
      });
      expect(await db.agentProfileProject.findMany({ where: { agentProfileId: profile.id } })).toEqual([
        { agentProfileId: profile.id, projectId: projects[1].id },
      ]);
    });

    it('clears the preferred references and the arrays', async () => {
      const { tool, model, projects, documents } = await references();
      const profile = await createProfile(
        minimal({
          preferredToolId: tool.id,
          preferredModelId: model.id,
          projectIds: [projects[0].id],
          knowledgeDocumentIds: [documents[0].id],
        }),
      );
      const cleared = expectResponse(
        await call('PATCH', `/agent-profiles/${profile.id}`, {
          preferredToolId: null,
          preferredModelId: null,
          projectIds: [],
          knowledgeDocumentIds: [],
          isEnabled: false,
        }),
        200,
        agentProfileResponseSchema,
      ).data;
      expect(cleared).toMatchObject({
        preferredToolId: null,
        preferredModelId: null,
        projectIds: [],
        knowledgeDocumentIds: [],
        isEnabled: false,
      });
    });

    it('keeps a reference archived after it was added, but refuses adding an archived one (G-08)', async () => {
      const [kept, added] = [await createProject(), await createProject()];
      const document = await createDocument();
      const profile = await createProfile(minimal({ projectIds: [kept.id], knowledgeDocumentIds: [document.id] }));
      await archiveProject(kept);
      await archiveProject(added);
      await archiveDocument(document);

      expect(expectResponse(await call('GET', `/agent-profiles/${profile.id}`), 200, agentProfileResponseSchema).data)
        .toMatchObject({ projectIds: [kept.id], knowledgeDocumentIds: [document.id] });

      const resent = await call('PATCH', `/agent-profiles/${profile.id}`, {
        projectIds: [kept.id],
        knowledgeDocumentIds: [document.id],
        name: 'Renamed',
      });
      expect(expectResponse(resent, 200, agentProfileResponseSchema).data).toMatchObject({
        name: 'Renamed',
        projectIds: [kept.id],
        knowledgeDocumentIds: [document.id],
      });

      const error = expectError(
        await call('PATCH', `/agent-profiles/${profile.id}`, { projectIds: [kept.id, added.id], name: 'Again' }),
        422,
        'INVALID_REFERENCE',
      );
      expect(error.details).toEqual([{ field: 'projectIds.1', code: 'archived', message: expect.any(String) }]);
      const stored = await db.agentProfile.findUnique({ where: { id: profile.id }, include: { projects: true } });
      expect(stored.name).toBe('Renamed');
      expect(stored.projects.map((link) => link.projectId)).toEqual([kept.id]);
    });

    it('replaces only the array that is sent; its join rows follow, in ascending order', async () => {
      const { projects, documents } = await references();
      const profile = await createProfile(
        minimal({ projectIds: projects.map((p) => p.id), knowledgeDocumentIds: [documents[0].id] }),
      );
      const reversed = documents.map((d) => d.id).sort(byId).reverse();
      const updated = expectResponse(
        await call('PATCH', `/agent-profiles/${profile.id}`, { knowledgeDocumentIds: reversed }),
        200,
        agentProfileResponseSchema,
      ).data;
      expect(updated.projectIds).toEqual(profile.projectIds);
      expect(updated.knowledgeDocumentIds).toEqual([...reversed].sort(byId));
      const links = await db.agentProfileKnowledgeDocument.findMany({ where: { agentProfileId: profile.id } });
      expect(links.map((link) => link.knowledgeDocumentId).sort(byId)).toEqual([...reversed].sort(byId));
      expect(await db.agentProfileProject.count({ where: { agentProfileId: profile.id } })).toBe(2);
    });

    it('answers 422 INVALID_REFERENCE for bad preferred references and an archived document, and writes nothing', async () => {
      const { tool, model, projects, documents } = await references();
      const profile = await createProfile(
        minimal({
          preferredToolId: tool.id,
          preferredModelId: model.id,
          projectIds: [projects[0].id],
          knowledgeDocumentIds: [documents[0].id],
        }),
      );
      const archivedDocument = await archiveDocument(await createDocument());
      const error = expectError(
        await call('PATCH', `/agent-profiles/${profile.id}`, {
          name: 'Renamed',
          isEnabled: false,
          preferredToolId: (await createTool(OTHER_OWNER)).id,
          preferredModelId: UNKNOWN_ID,
          projectIds: [projects[1].id],
          knowledgeDocumentIds: [documents[1].id, archivedDocument.id],
        }),
        422,
        'INVALID_REFERENCE',
      );
      expect(error.details.map(({ field, code }) => [field, code])).toEqual([
        ['preferredToolId', 'not_found'],
        ['preferredModelId', 'not_found'],
        ['knowledgeDocumentIds.1', 'archived'],
      ]);
      const read = await call('GET', `/agent-profiles/${profile.id}`);
      expect(expectResponse(read, 200, agentProfileResponseSchema).data).toEqual(profile);
    });

    it('answers 404 before checking references', async () => {
      expectError(
        await call('PATCH', `/agent-profiles/${UNKNOWN_ID}`, { preferredToolId: UNKNOWN_ID }),
        404,
        'RESOURCE_NOT_FOUND',
      );
    });

    it.each([
      ['an empty body', {}],
      ['an explicit null name', { name: null }],
      ['a read-only field', { id: UNKNOWN_ID }],
      ['an updatedAt', { updatedAt: '2026-12-01T00:00:00.000Z' }],
    ])('rejects %s with 400 VALIDATION_ERROR', async (_case, payload) => {
      const profile = await createProfile();
      expectError(await call('PATCH', `/agent-profiles/${profile.id}`, payload), 400, 'VALIDATION_ERROR');
    });
  });

  describe('POST /agent-profiles/:profileId/duplicate', () => {
    const duplicate = async (id, payload) =>
      expectResponse(await call('POST', `/agent-profiles/${id}/duplicate`, payload), 201, agentProfileResponseSchema)
        .data;

    it('copies every field into a new profile with a copy name; the source is unchanged', async () => {
      const { tool, model, projects, documents } = await references();
      const source = await createProfile(
        minimal({
          description: 'Reviews',
          preferredToolId: tool.id,
          preferredModelId: model.id,
          capabilities: ['code_review'],
          projectIds: projects.map((p) => p.id),
          knowledgeDocumentIds: documents.map((d) => d.id),
          isEnabled: false,
        }),
      );
      const copy = await duplicate(source.id);
      expect(copy).toEqual({
        ...source,
        id: expect.any(String),
        name: 'Code Reviewer — Copy',
        createdAt: expect.any(String),
        updatedAt: expect.any(String),
      });
      expect(copy.id).not.toBe(source.id);
      const read = await call('GET', `/agent-profiles/${source.id}`);
      expect(expectResponse(read, 200, agentProfileResponseSchema).data).toEqual(source);
    });

    it('picks the next free copy name, and uses a given name as is', async () => {
      const source = await createProfile();
      expect((await duplicate(source.id, {})).name).toBe('Code Reviewer — Copy');
      expect((await duplicate(source.id)).name).toBe('Code Reviewer — Copy 2');
      expect((await duplicate(source.id, { name: '  Code Reviewer — Copy  ' })).name).toBe('Code Reviewer — Copy');
      expect((await duplicate(source.id)).name).toBe('Code Reviewer — Copy 3');
    });

    it("reuses a freed copy name, copies a copy, and ignores another owner's names", async () => {
      const source = await createProfile();
      await db.agentProfile.create({
        data: { ownerId: OTHER_OWNER, name: 'Code Reviewer — Copy', role: 'reviewer', instructions: 'x' },
      });
      const first = await duplicate(source.id);
      expect(first.name).toBe('Code Reviewer — Copy');
      expect((await duplicate(source.id)).name).toBe('Code Reviewer — Copy 2');
      await call('PATCH', `/agent-profiles/${first.id}`, { name: 'Renamed copy' });
      expect((await duplicate(source.id)).name).toBe('Code Reviewer — Copy');
      expect((await duplicate(first.id)).name).toBe('Renamed copy — Copy');
    });

    it('keeps a disabled preferred tool; the copy and the source change independently', async () => {
      const tool = await createTool();
      const source = await createProfile(minimal({ preferredToolId: tool.id, capabilities: ['a'] }));
      await db.aiTool.update({ where: { id: tool.id }, data: { isEnabled: false } });
      const copy = await duplicate(source.id);
      expect(copy).toMatchObject({ preferredToolId: tool.id, isEnabled: true });

      await call('PATCH', `/agent-profiles/${copy.id}`, { isEnabled: false, capabilities: ['b'] });
      const read = async (id) =>
        expectResponse(await call('GET', `/agent-profiles/${id}`), 200, agentProfileResponseSchema).data;
      expect(await read(source.id)).toEqual(source);
      expect(await read(copy.id)).toMatchObject({ isEnabled: false, capabilities: ['b'] });
    });

    it('shortens a long name so the copy name fits 100 characters', async () => {
      const source = await createProfile(minimal({ name: 'x'.repeat(100) }));
      const copy = await duplicate(source.id);
      expect(copy.name).toBe(`${'x'.repeat(93)} — Copy`);
      expect(copy.name).toHaveLength(100);
    });

    it('gives concurrent duplicates different names, also of different profiles with the same name', async () => {
      const [first, second] = [await createProfile(), await createProfile()];
      const copies = await Promise.all([duplicate(first.id), duplicate(second.id), duplicate(second.id)]);
      expect(copies.map((copy) => copy.name).sort()).toEqual([
        'Code Reviewer — Copy',
        'Code Reviewer — Copy 2',
        'Code Reviewer — Copy 3',
      ]);
    });

    it('waits for a concurrent copy-name holder, then picks the next free name', async () => {
      const source = await createProfile();
      let pending;
      await db.$transaction(async (tx) => {
        // Another duplicate holds the owner's copy-name lock and is about to commit `— Copy`.
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`agent_profiles.copy_name:${OWNER}`}, 0))`;
        pending = call('POST', `/agent-profiles/${source.id}/duplicate`);
        await new Promise((resolve) => {
          setTimeout(resolve, 300);
        });
        await tx.agentProfile.create({
          data: { ownerId: OWNER, name: 'Code Reviewer — Copy', role: 'reviewer', instructions: 'x' },
        });
      });
      expect(expectResponse(await pending, 201, agentProfileResponseSchema).data.name).toBe('Code Reviewer — Copy 2');
    });

    it('leaves out archived projects and documents (still-valid references only)', async () => {
      const { projects, documents } = await references();
      const source = await createProfile(
        minimal({ projectIds: projects.map((p) => p.id), knowledgeDocumentIds: documents.map((d) => d.id) }),
      );
      await archiveProject(projects[0]);
      await archiveDocument(documents[1]);
      const copy = await duplicate(source.id);
      expect(copy.projectIds).toEqual([projects[1].id]);
      expect(copy.knowledgeDocumentIds).toEqual([documents[0].id]);
    });

    it.each([
      ['an empty name', { name: ' ' }],
      ['a name over 100 characters', { name: 'x'.repeat(101) }],
      ['another field', { role: 'other' }],
    ])('rejects %s with 400 VALIDATION_ERROR', async (_case, payload) => {
      const source = await createProfile();
      expectError(await call('POST', `/agent-profiles/${source.id}/duplicate`, payload), 400, 'VALIDATION_ERROR');
      expect(await count()).toBe(1);
    });
  });
});
