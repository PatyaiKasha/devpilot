// Projects endpoints (contract §7.1, §8.1, G-07, G-16, G-17) against the
// `_test` database, through the real app with an injected actor.
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { errorResponseSchema, projectFolderListingResponseSchema, projectListResponseSchema, projectResponseSchema } from '@devpilot/contracts';
import { createDbClient } from '@devpilot/database';
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';

import { createActor } from '../src/auth/actor.js';

import { createTestApp, TEST_DATABASE_URL } from './helpers.js';

// This file's own actors: no other test file sees their rows.
const OWNER = '9f0e0000-0000-4000-8000-000000000001';
const OTHER_OWNER = '9f0e0000-0000-4000-8000-000000000002';
const UNKNOWN_ID = '9f0e0000-0000-4000-8000-0000000000ff';

const actorAdapter = (id) => ({ authenticate: async () => createActor(id) });

describe.skipIf(!TEST_DATABASE_URL)('Projects API', () => {
  const db = TEST_DATABASE_URL ? createDbClient({ connectionString: TEST_DATABASE_URL }) : undefined;
  let app;

  const cleanUp = () => db.project.deleteMany({ where: { ownerId: { in: [OWNER, OTHER_OWNER] } } });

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

  async function createProject(payload) {
    return expectResponse(await call('POST', '/projects', payload), 201, projectResponseSchema).data;
  }

  describe('POST /projects', () => {
    it('creates an active project with defaults', async () => {
      const project = await createProject({ name: '  DevPilot  ' });
      expect(project).toEqual({
        id: expect.any(String),
        name: 'DevPilot',
        description: null,
        status: 'active',
        techStack: [],
        repositoryUrl: null,
        localPath: null,
        instructions: null,
        createdAt: expect.any(String),
        updatedAt: expect.any(String),
        archivedAt: null,
      });
      const stored = await db.project.findUnique({ where: { id: project.id } });
      expect(stored.ownerId).toBe(OWNER);
    });

    it('stores every editable field, and empty optional text as null (G-16)', async () => {
      const project = await createProject({
        name: 'Full',
        description: '   ',
        techStack: [' React ', 'Node.js'],
        repositoryUrl: 'https://github.com/example/full',
        instructions: 'Use ESM.',
      });
      expect(project).toMatchObject({
        description: null,
        techStack: ['React', 'Node.js'],
        repositoryUrl: 'https://github.com/example/full',
        instructions: 'Use ESM.',
      });
    });

    it.each([
      ['a missing name', {}],
      ['a whitespace-only name', { name: '   ' }],
      ['a server-managed field', { name: 'X', status: 'archived' }],
      ['an owner', { name: 'X', ownerId: OTHER_OWNER }],
      ['a relative local folder', { name: 'X', localPath: 'work/app' }],
      ['a local folder with ".."', { name: 'X', localPath: '/work/../etc' }],
      ['a non-HTTP URL', { name: 'X', repositoryUrl: 'ftp://example.com/repo' }],
    ])('rejects %s with 400 VALIDATION_ERROR', async (_case, payload) => {
      expectError(await call('POST', '/projects', payload), 400, 'VALIDATION_ERROR');
      expect(await db.project.count({ where: { ownerId: OWNER } })).toBe(0);
    });
  });

  describe('GET /projects/:projectId', () => {
    it('returns the project', async () => {
      const project = await createProject({ name: 'One' });
      const body = expectResponse(await call('GET', `/projects/${project.id}`), 200, projectResponseSchema);
      expect(body.data).toEqual(project);
    });

    it.each([
      ['an unknown ID', UNKNOWN_ID],
      ['a malformed ID', 'not-a-uuid'],
    ])('answers 404 RESOURCE_NOT_FOUND for %s', async (_case, id) => {
      expectError(await call('GET', `/projects/${id}`), 404, 'RESOURCE_NOT_FOUND');
    });

    it("answers 404 for another owner's project", async () => {
      const foreign = await db.project.create({ data: { ownerId: OTHER_OWNER, name: 'Theirs' } });
      expectError(await call('GET', `/projects/${foreign.id}`), 404, 'RESOURCE_NOT_FOUND');
      expectError(await call('PATCH', `/projects/${foreign.id}`, { name: 'Mine' }), 404, 'RESOURCE_NOT_FOUND');
      expectError(await call('POST', `/projects/${foreign.id}/archive`), 404, 'RESOURCE_NOT_FOUND');
      expect((await db.project.findUnique({ where: { id: foreign.id } })).name).toBe('Theirs');
    });
  });

  describe('GET /projects', () => {
    async function seedList() {
      const alpha = await createProject({ name: 'Alpha', description: 'Website rewrite' });
      const beta = await createProject({ name: 'Beta' });
      const gamma = await createProject({ name: 'Gamma', description: 'Old WEBSITE' });
      await call('POST', `/projects/${gamma.id}/archive`);
      // Fixed timestamps: the default order must not depend on request timing.
      for (const [project, minute] of [[alpha, 1], [beta, 2], [gamma, 3]]) {
        await db.project.update({
          where: { id: project.id },
          data: { updatedAt: new Date(`2026-12-01T10:0${minute}:00.000Z`) },
        });
      }
      await db.project.create({ data: { ownerId: OTHER_OWNER, name: 'Alpha of someone else' } });
      return { alpha, beta, gamma };
    }

    const list = async (query = '') =>
      expectResponse(await call('GET', `/projects${query}`), 200, projectListResponseSchema);

    it('lists active projects of the actor, most recently updated first', async () => {
      const { alpha, beta } = await seedList();
      const body = await list();
      expect(body.data.map((p) => p.id)).toEqual([beta.id, alpha.id]);
      expect(body.meta).toEqual({ page: 1, pageSize: 20, totalItems: 2, totalPages: 1 });
    });

    it('filters by status', async () => {
      const { gamma } = await seedList();
      expect((await list('?status=archived')).data.map((p) => p.id)).toEqual([gamma.id]);
      expect((await list('?status=all&sortBy=name&sortOrder=asc')).data.map((p) => p.name)).toEqual([
        'Alpha',
        'Beta',
        'Gamma',
      ]);
    });

    it('matches q against name or description, case-insensitively, after trimming', async () => {
      await seedList();
      const names = async (query) => (await list(query)).data.map((p) => p.name);
      expect(await names('?status=all&q=%20website%20&sortBy=name&sortOrder=asc')).toEqual(['Alpha', 'Gamma']);
      expect(await names('?q=BET')).toEqual(['Beta']);
      expect(await names('?q=%20%20')).toEqual(['Beta', 'Alpha']);
    });

    it('paginates with consistent meta', async () => {
      await seedList();
      const body = await list('?status=all&sortBy=name&sortOrder=asc&page=2&pageSize=2');
      expect(body.data.map((p) => p.name)).toEqual(['Gamma']);
      expect(body.meta).toEqual({ page: 2, pageSize: 2, totalItems: 3, totalPages: 2 });

      const empty = await list('?status=all&page=5&pageSize=2');
      expect(empty.data).toEqual([]);
      expect(empty.meta).toEqual({ page: 5, pageSize: 2, totalItems: 3, totalPages: 2 });
    });

    it('pages through equal sort values without overlaps or gaps', async () => {
      const ids = [];
      for (let index = 0; index < 5; index += 1) ids.push((await createProject({ name: `Tie ${index}` })).id);
      await db.project.updateMany({
        where: { id: { in: ids } },
        data: { updatedAt: new Date('2026-12-01T10:00:00.000Z') },
      });

      const seen = [];
      for (const page of [1, 2, 3]) {
        const body = await list(`?page=${page}&pageSize=2`);
        expect(body.meta).toEqual({ page, pageSize: 2, totalItems: 5, totalPages: 3 });
        seen.push(...body.data.map((p) => p.id));
      }
      // `id` breaks the tie in the sort order (UUIDs compare like lowercase hex).
      expect(seen).toEqual(ids.toSorted().toReversed());
    });

    it.each(['?status=deleted', '?sortBy=status', '?sortOrder=up', '?page=0', '?pageSize=101', '?ownerId=x'])(
      'rejects %s with 400 VALIDATION_ERROR',
      async (query) => {
        expectError(await call('GET', `/projects${query}`), 400, 'VALIDATION_ERROR');
      },
    );
  });

  describe('PATCH /projects/:projectId', () => {
    it('updates only the given fields and returns the latest representation', async () => {
      const project = await createProject({ name: 'Before', description: 'Keep', techStack: ['A'] });
      const body = expectResponse(
        await call('PATCH', `/projects/${project.id}`, { name: ' After ', techStack: ['B', 'C'], instructions: '' }),
        200,
        projectResponseSchema,
      );
      expect(body.data).toMatchObject({
        name: 'After',
        description: 'Keep',
        techStack: ['B', 'C'],
        instructions: null,
        createdAt: project.createdAt,
      });
      expect(Date.parse(body.data.updatedAt)).toBeGreaterThanOrEqual(Date.parse(project.updatedAt));
    });

    it('clears a nullable field with null', async () => {
      const project = await createProject({ name: 'P', description: 'Text' });
      const body = expectResponse(await call('PATCH', `/projects/${project.id}`, { description: null }), 200, projectResponseSchema);
      expect(body.data.description).toBeNull();
    });

    it.each([
      ['an empty body', {}],
      ['a status change', { status: 'archived' }],
      ['a timestamp', { archivedAt: null }],
      ['a null name', { name: null }],
    ])('rejects %s with 400 VALIDATION_ERROR', async (_case, payload) => {
      const project = await createProject({ name: 'P' });
      expectError(await call('PATCH', `/projects/${project.id}`, payload), 400, 'VALIDATION_ERROR');
    });

    it('answers 409 ALREADY_ARCHIVED for an archived project (G-07) and changes nothing', async () => {
      const project = await createProject({ name: 'P' });
      await call('POST', `/projects/${project.id}/archive`);
      expectError(await call('PATCH', `/projects/${project.id}`, { name: 'Changed' }), 409, 'ALREADY_ARCHIVED');
      expect((await db.project.findUnique({ where: { id: project.id } })).name).toBe('P');
    });

    it('answers 404 for an unknown or malformed ID', async () => {
      expectError(await call('PATCH', `/projects/${UNKNOWN_ID}`, { name: 'X' }), 404, 'RESOURCE_NOT_FOUND');
      expectError(await call('PATCH', '/projects/nope', { name: 'X' }), 404, 'RESOURCE_NOT_FOUND');
    });
  });

  describe('localPath (contract §7.1)', () => {
    let base;
    beforeEach(async () => {
      base = await realpath(await mkdtemp(path.join(tmpdir(), 'devpilot-projects-')));
      for (const folder of ['work/app', 'outside']) {
        await mkdir(path.join(base, folder, '.git'), { recursive: true });
        await writeFile(path.join(base, folder, '.git/HEAD'), 'ref: refs/heads/main\n');
      }
    });
    afterEach(() => rm(base, { recursive: true, force: true }));

    async function useRoots(roots) {
      await app.close();
      app = await createTestApp({ authAdapter: actorAdapter(OWNER), env: { PROJECT_ROOTS: roots } });
    }

    it('stores, returns and clears a folder inside PROJECT_ROOTS', async () => {
      await useRoots(`${base}/work`);
      const localPath = `${base}/work/app`;
      const project = await createProject({ name: 'P', localPath });
      expect(project.localPath).toBe(localPath);

      const url = `/projects/${project.id}`;
      const renamed = expectResponse(await call('PATCH', url, { name: 'Q' }), 200, projectResponseSchema).data;
      expect(renamed.localPath).toBe(localPath);
      const cleared = expectResponse(await call('PATCH', url, { localPath: '' }), 200, projectResponseSchema).data;
      expect(cleared.localPath).toBeNull();
    });

    it('gives the same 422 for a folder outside and a missing one, and changes nothing', async () => {
      await useRoots(`${base}/work`);
      const project = await createProject({ name: 'P' });
      const answers = [];
      for (const folder of ['outside', 'missing', 'work/missing']) {
        const payload = { localPath: `${base}/${folder}` };
        answers.push(expectError(await call('PATCH', `/projects/${project.id}`, payload), 422, 'INVALID_PROJECT_PATH'));
        expectError(await call('POST', '/projects', { name: 'New', ...payload }), 422, 'INVALID_PROJECT_PATH');
      }
      expect(new Set(answers.map(({ message }) => message)).size).toBe(1);
      expect(answers[0].message).not.toContain(base);
      expect(await db.project.findMany({ where: { ownerId: OWNER }, select: { name: true, localPath: true } })).toEqual([
        { name: 'P', localPath: null },
      ]);
    });

    it('refuses every folder while PROJECT_ROOTS is empty', async () => {
      const payload = { name: 'P', localPath: `${base}/work/app` };
      expectError(await call('POST', '/projects', payload), 422, 'INVALID_PROJECT_PATH');
    });
  });

  describe('GET /project-folders (contract §7.9)', () => {
    let base;
    beforeEach(async () => {
      base = await realpath(await mkdtemp(path.join(tmpdir(), 'devpilot-folders-')));
      await mkdir(path.join(base, 'work/app/.git'), { recursive: true });
      await writeFile(path.join(base, 'work/app/.git/HEAD'), 'ref: refs/heads/main\n');
      await mkdir(path.join(base, 'outside'));
      await app.close();
      app = await createTestApp({ authAdapter: actorAdapter(OWNER), env: { PROJECT_ROOTS: `${base}/work` } });
    });
    afterEach(() => rm(base, { recursive: true, force: true }));

    const list = (folder) =>
      call('GET', `/project-folders${folder === undefined ? '' : `?path=${encodeURIComponent(folder)}`}`);

    it('leads from the allowed folders to a folder that a project accepts', async () => {
      const roots = expectResponse(await list(), 200, projectFolderListingResponseSchema).data;
      expect(roots.folders.map((folder) => folder.path)).toEqual([`${base}/work`]);
      const { folders } = expectResponse(await list(roots.folders[0].path), 200, projectFolderListingResponseSchema).data;
      expect(folders).toEqual([{ name: 'app', path: `${base}/work/app`, isGitWorkingTree: true }]);
      await createProject({ name: 'P', localPath: folders[0].path });
    });

    it('gives the same 422 for a folder outside and a missing one', async () => {
      const answers = [];
      for (const folder of ['outside', 'missing', 'work/missing']) {
        answers.push(expectError(await list(`${base}/${folder}`), 422, 'INVALID_PROJECT_PATH'));
      }
      expect(new Set(answers.map(({ message }) => message)).size).toBe(1);
      expect(answers[0].message).not.toContain(base);
    });

    it('rejects a path that is not absolute or has ".."', async () => {
      expectError(await list('work'), 400, 'VALIDATION_ERROR');
      expectError(await list(`${base}/work/../outside`), 400, 'VALIDATION_ERROR');
    });

    it('needs an actor', async () => {
      await app.close();
      app = await createTestApp({ authAdapter: { authenticate: async () => null }, env: { PROJECT_ROOTS: `${base}/work` } });
      expectError(await list(), 401, 'UNAUTHORIZED');
    });
  });

  describe('archive and restore', () => {
    it('archives, refuses to archive again without touching timestamps, then restores', async () => {
      const project = await createProject({ name: 'Lifecycle' });

      const archived = expectResponse(await call('POST', `/projects/${project.id}/archive`), 200, projectResponseSchema).data;
      expect(archived).toMatchObject({ status: 'archived', archivedAt: expect.any(String) });

      expectError(await call('POST', `/projects/${project.id}/archive`), 409, 'ALREADY_ARCHIVED');
      const stored = await db.project.findUnique({ where: { id: project.id } });
      expect(stored.archivedAt.toISOString()).toBe(archived.archivedAt);
      expect(stored.updatedAt.toISOString()).toBe(archived.updatedAt);

      const restored = expectResponse(await call('POST', `/projects/${project.id}/restore`), 200, projectResponseSchema).data;
      expect(restored).toMatchObject({ status: 'active', archivedAt: null });

      expectError(await call('POST', `/projects/${project.id}/restore`), 409, 'NOT_ARCHIVED');
    });

    it('answers 404 for unknown or malformed IDs', async () => {
      for (const action of ['archive', 'restore']) {
        expectError(await call('POST', `/projects/${UNKNOWN_ID}/${action}`), 404, 'RESOURCE_NOT_FOUND');
        expectError(await call('POST', `/projects/x/${action}`), 404, 'RESOURCE_NOT_FOUND');
      }
    });
  });

  it('requires an authenticated actor', async () => {
    const anonymous = await createTestApp({ authAdapter: { authenticate: async () => null } });
    try {
      for (const [method, url] of [
        ['GET', '/projects'],
        ['POST', '/projects'],
        ['GET', `/projects/${UNKNOWN_ID}`],
      ]) {
        const response = await anonymous.inject({ method, url: `/api/v1${url}`, payload: { name: 'X' } });
        expectError(response, 401, 'UNAUTHORIZED');
      }
    } finally {
      await anonymous.close();
    }
  });
});
