// AI Tools endpoints (contract §7.3, §8.3, G-03, G-11, G-16, G-17) against
// the `_test` database, through the real app with an injected actor.
import { aiToolListResponseSchema, aiToolResponseSchema, errorResponseSchema } from '@devpilot/contracts';
import { createDbClient } from '@devpilot/database';
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';

import { createActor } from '../src/auth/actor.js';

import { createTestApp, TEST_DATABASE_URL } from './helpers.js';

// This file's own actors: no other test file sees their rows.
const OWNER = 'a1700000-0000-4000-8000-000000000001';
const OTHER_OWNER = 'a1700000-0000-4000-8000-000000000002';
const UNKNOWN_ID = 'a1700000-0000-4000-8000-0000000000ff';

const actorAdapter = (id) => ({ authenticate: async () => createActor(id) });

describe.skipIf(!TEST_DATABASE_URL)('AI Tools API', () => {
  const db = TEST_DATABASE_URL ? createDbClient({ connectionString: TEST_DATABASE_URL }) : undefined;
  let app;

  const cleanUp = () => db.aiTool.deleteMany({ where: { ownerId: { in: [OWNER, OTHER_OWNER] } } });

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

  async function createTool(payload) {
    return expectResponse(await call('POST', '/ai-tools', payload), 201, aiToolResponseSchema).data;
  }

  describe('POST /ai-tools', () => {
    it('creates an enabled tool with defaults, owned by the actor', async () => {
      const tool = await createTool({ name: '  Cursor  ', category: 'ide' });
      expect(tool).toEqual({
        id: expect.any(String),
        name: 'Cursor',
        description: null,
        websiteUrl: null,
        category: 'ide',
        notes: null,
        isEnabled: true,
        createdAt: expect.any(String),
        updatedAt: expect.any(String),
      });
      expect((await db.aiTool.findUnique({ where: { id: tool.id } })).ownerId).toBe(OWNER);
    });

    it('stores every editable field, and empty optional text as null (G-16)', async () => {
      const tool = await createTool({
        name: 'Warp',
        description: '  ',
        websiteUrl: 'https://www.warp.dev',
        category: 'terminal',
        notes: 'Try the AI command search.',
        isEnabled: false,
      });
      expect(tool).toMatchObject({
        description: null,
        websiteUrl: 'https://www.warp.dev',
        category: 'terminal',
        notes: 'Try the AI command search.',
        isEnabled: false,
      });
    });

    it.each([
      ['a missing category', { name: 'X' }],
      ['a missing name', { category: 'ide' }],
      ['an unknown category', { name: 'X', category: 'browser' }],
      ['a whitespace-only name', { name: '   ', category: 'ide' }],
      ['a name over 100 characters', { name: 'x'.repeat(101), category: 'ide' }],
      ['a non-HTTP URL', { name: 'X', category: 'ide', websiteUrl: 'javascript:alert(1)' }],
      ['an API key field', { name: 'X', category: 'ide', apiKey: 'secret' }],
      ['an owner', { name: 'X', category: 'ide', ownerId: OTHER_OWNER }],
      ['a string isEnabled', { name: 'X', category: 'ide', isEnabled: 'false' }],
    ])('rejects %s with 400 VALIDATION_ERROR', async (_case, payload) => {
      expectError(await call('POST', '/ai-tools', payload), 400, 'VALIDATION_ERROR');
      expect(await db.aiTool.count({ where: { ownerId: OWNER } })).toBe(0);
    });
  });

  describe('GET /ai-tools/:toolId', () => {
    it('returns the tool', async () => {
      const tool = await createTool({ name: 'One', category: 'ide' });
      const body = expectResponse(await call('GET', `/ai-tools/${tool.id}`), 200, aiToolResponseSchema);
      expect(body.data).toEqual(tool);
    });

    it.each([
      ['an unknown ID', UNKNOWN_ID],
      ['a malformed ID', 'not-a-uuid'],
    ])('answers 404 RESOURCE_NOT_FOUND for %s', async (_case, id) => {
      expectError(await call('GET', `/ai-tools/${id}`), 404, 'RESOURCE_NOT_FOUND');
    });

    it("answers 404 for another owner's tool and never changes it", async () => {
      const foreign = await db.aiTool.create({ data: { ownerId: OTHER_OWNER, name: 'Theirs', category: 'ide' } });
      expectError(await call('GET', `/ai-tools/${foreign.id}`), 404, 'RESOURCE_NOT_FOUND');
      expectError(await call('PATCH', `/ai-tools/${foreign.id}`, { name: 'Mine' }), 404, 'RESOURCE_NOT_FOUND');
      expect((await db.aiTool.findUnique({ where: { id: foreign.id } })).name).toBe('Theirs');
    });
  });

  describe('GET /ai-tools', () => {
    async function seedList() {
      const cursor = await createTool({ name: 'Cursor', category: 'ide', description: 'AI code editor' });
      const zed = await createTool({ name: 'Zed', category: 'ide', isEnabled: false });
      const perplexity = await createTool({ name: 'Perplexity', category: 'research', description: 'Answers with EDITOR picks' });
      // Fixed timestamps: the default order must not depend on request timing.
      for (const [tool, minute] of [[cursor, 1], [zed, 2], [perplexity, 3]]) {
        await db.aiTool.update({ where: { id: tool.id }, data: { updatedAt: new Date(`2026-12-01T10:0${minute}:00.000Z`) } });
      }
      await db.aiTool.create({ data: { ownerId: OTHER_OWNER, name: 'Cursor of someone else', category: 'ide' } });
      return { cursor, zed, perplexity };
    }

    const list = async (query = '') =>
      expectResponse(await call('GET', `/ai-tools${query}`), 200, aiToolListResponseSchema);
    const names = async (query) => (await list(query)).data.map((t) => t.name);

    it("lists the actor's tools, most recently updated first (G-03)", async () => {
      const { cursor, zed, perplexity } = await seedList();
      const body = await list();
      expect(body.data.map((t) => t.id)).toEqual([perplexity.id, zed.id, cursor.id]);
      expect(body.meta).toEqual({ page: 1, pageSize: 20, totalItems: 3, totalPages: 1 });
    });

    it('filters by category and isEnabled, combined with AND (G-11)', async () => {
      await seedList();
      expect(await names('?category=ide&sortBy=name&sortOrder=asc')).toEqual(['Cursor', 'Zed']);
      expect(await names('?isEnabled=false')).toEqual(['Zed']);
      expect(await names('?isEnabled=true&sortBy=name&sortOrder=asc')).toEqual(['Cursor', 'Perplexity']);
      expect(await names('?category=ide&isEnabled=true')).toEqual(['Cursor']);
      expect(await names('?category=design')).toEqual([]);
    });

    it('matches q against name or description, case-insensitively, after trimming (G-17)', async () => {
      await seedList();
      expect(await names('?q=%20editor%20&sortBy=name&sortOrder=asc')).toEqual(['Cursor', 'Perplexity']);
      expect(await names('?q=ZE')).toEqual(['Zed']);
      expect(await names('?q=%20%20')).toEqual(['Perplexity', 'Zed', 'Cursor']);
    });

    it('paginates with consistent meta', async () => {
      await seedList();
      const body = await list('?sortBy=name&sortOrder=asc&page=2&pageSize=2');
      expect(body.data.map((t) => t.name)).toEqual(['Zed']);
      expect(body.meta).toEqual({ page: 2, pageSize: 2, totalItems: 3, totalPages: 2 });
    });

    it.each([
      '?isEnabled=1',
      '?isEnabled=TRUE',
      '?isEnabled=',
      '?category=browser',
      '?sortBy=category',
      '?sortOrder=up',
      '?pageSize=101',
      `?q=${'x'.repeat(201)}`,
      '?ownerId=x',
    ])('rejects %s with 400 VALIDATION_ERROR', async (query) => {
      expectError(await call('GET', `/ai-tools${query}`), 400, 'VALIDATION_ERROR');
    });
  });

  describe('PATCH /ai-tools/:toolId', () => {
    it('updates only the given fields and returns the latest representation', async () => {
      const tool = await createTool({ name: 'Before', category: 'ide', description: 'Keep' });
      const body = expectResponse(
        await call('PATCH', `/ai-tools/${tool.id}`, { name: ' After ', isEnabled: false, notes: '' }),
        200,
        aiToolResponseSchema,
      );
      expect(body.data).toMatchObject({
        name: 'After',
        description: 'Keep',
        category: 'ide',
        isEnabled: false,
        notes: null,
        createdAt: tool.createdAt,
      });
      expect(Date.parse(body.data.updatedAt)).toBeGreaterThanOrEqual(Date.parse(tool.updatedAt));
    });

    it('clears a nullable field with null', async () => {
      const tool = await createTool({ name: 'T', category: 'ide', websiteUrl: 'https://example.com' });
      const body = expectResponse(await call('PATCH', `/ai-tools/${tool.id}`, { websiteUrl: null }), 200, aiToolResponseSchema);
      expect(body.data.websiteUrl).toBeNull();
    });

    it.each([
      ['an empty body', {}],
      ['a null name', { name: null }],
      ['a null category', { category: null }],
      ['a timestamp', { createdAt: '2026-01-01T00:00:00.000Z' }],
      ['an unknown category', { category: 'browser' }],
    ])('rejects %s with 400 VALIDATION_ERROR', async (_case, payload) => {
      const tool = await createTool({ name: 'T', category: 'ide' });
      expectError(await call('PATCH', `/ai-tools/${tool.id}`, payload), 400, 'VALIDATION_ERROR');
    });

    it('answers 404 for an unknown or malformed ID', async () => {
      expectError(await call('PATCH', `/ai-tools/${UNKNOWN_ID}`, { name: 'X' }), 404, 'RESOURCE_NOT_FOUND');
      expectError(await call('PATCH', '/ai-tools/nope', { name: 'X' }), 404, 'RESOURCE_NOT_FOUND');
    });
  });

  it('has no delete endpoint in v1', async () => {
    const tool = await createTool({ name: 'Keep', category: 'ide' });
    expectError(await call('DELETE', `/ai-tools/${tool.id}`), 404, 'RESOURCE_NOT_FOUND');
    expect(await db.aiTool.findUnique({ where: { id: tool.id } })).not.toBeNull();
  });

  it('requires an authenticated actor', async () => {
    const anonymous = await createTestApp({ authAdapter: { authenticate: async () => null } });
    try {
      for (const [method, url] of [
        ['GET', '/ai-tools'],
        ['POST', '/ai-tools'],
        ['GET', `/ai-tools/${UNKNOWN_ID}`],
        ['PATCH', `/ai-tools/${UNKNOWN_ID}`],
      ]) {
        const response = await anonymous.inject({ method, url: `/api/v1${url}`, payload: { name: 'X', category: 'ide' } });
        expectError(response, 401, 'UNAUTHORIZED');
      }
    } finally {
      await anonymous.close();
    }
  });
});
