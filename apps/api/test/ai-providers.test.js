// AI Providers endpoints (contract §7.4, §8.4, G-03, G-16, G-17) against the
// `_test` database, through the real app with an injected actor.
import { aiProviderListResponseSchema, aiProviderResponseSchema, errorResponseSchema } from '@devpilot/contracts';
import { createDbClient } from '@devpilot/database';
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';

import { createActor } from '../src/auth/actor.js';

import { createTestApp, TEST_DATABASE_URL } from './helpers.js';

// This file's own actors: no other test file sees their rows.
const OWNER = 'a1900000-0000-4000-8000-000000000001';
const OTHER_OWNER = 'a1900000-0000-4000-8000-000000000002';
const UNKNOWN_ID = 'a1900000-0000-4000-8000-0000000000ff';

const actorAdapter = (id) => ({ authenticate: async () => createActor(id) });

describe.skipIf(!TEST_DATABASE_URL)('AI Providers API', () => {
  const db = TEST_DATABASE_URL ? createDbClient({ connectionString: TEST_DATABASE_URL }) : undefined;
  let app;

  // Models first: the providers they reference cannot be deleted before them.
  const cleanUp = async () => {
    const owners = { ownerId: { in: [OWNER, OTHER_OWNER] } };
    await db.aiModel.deleteMany({ where: owners });
    await db.aiProvider.deleteMany({ where: owners });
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

  async function createProvider(payload) {
    return expectResponse(await call('POST', '/ai-providers', payload), 201, aiProviderResponseSchema).data;
  }

  describe('POST /ai-providers', () => {
    it('creates a provider with defaults, owned by the actor', async () => {
      const provider = await createProvider({ name: '  OpenAI  ' });
      expect(provider).toEqual({
        id: expect.any(String),
        name: 'OpenAI',
        websiteUrl: null,
        notes: null,
        createdAt: expect.any(String),
        updatedAt: expect.any(String),
      });
      expect((await db.aiProvider.findUnique({ where: { id: provider.id } })).ownerId).toBe(OWNER);
    });

    it('stores every editable field, and empty optional text as null (G-16)', async () => {
      const provider = await createProvider({ name: 'Anthropic', websiteUrl: 'https://www.anthropic.com', notes: '   ' });
      expect(provider).toMatchObject({ websiteUrl: 'https://www.anthropic.com', notes: null });
    });

    it.each([
      ['a missing name', {}],
      ['a whitespace-only name', { name: '   ' }],
      ['a name over 100 characters', { name: 'x'.repeat(101) }],
      ['notes over 2,000 characters', { name: 'X', notes: 'n'.repeat(2001) }],
      ['a non-HTTP URL', { name: 'X', websiteUrl: 'ftp://example.com' }],
      ['an API key field', { name: 'X', apiKey: 'secret' }],
      ['an owner', { name: 'X', ownerId: OTHER_OWNER }],
    ])('rejects %s with 400 VALIDATION_ERROR', async (_case, payload) => {
      expectError(await call('POST', '/ai-providers', payload), 400, 'VALIDATION_ERROR');
      expect(await db.aiProvider.count({ where: { ownerId: OWNER } })).toBe(0);
    });
  });

  describe('GET /ai-providers', () => {
    async function seedList() {
      const anthropic = await createProvider({ name: 'Anthropic' });
      const openai = await createProvider({ name: 'OpenAI', notes: 'anthropic is not in my name' });
      const google = await createProvider({ name: 'Google' });
      for (const [provider, minute] of [[anthropic, 1], [openai, 2], [google, 3]]) {
        await db.aiProvider.update({ where: { id: provider.id }, data: { updatedAt: new Date(`2026-12-01T10:0${minute}:00.000Z`) } });
      }
      await db.aiProvider.create({ data: { ownerId: OTHER_OWNER, name: 'Anthropic of someone else' } });
      return { anthropic, openai, google };
    }

    const list = async (query = '') =>
      expectResponse(await call('GET', `/ai-providers${query}`), 200, aiProviderListResponseSchema);
    const names = async (query) => (await list(query)).data.map((p) => p.name);

    it("lists the actor's providers, most recently updated first (G-03)", async () => {
      const { anthropic, openai, google } = await seedList();
      const body = await list();
      expect(body.data.map((p) => p.id)).toEqual([google.id, openai.id, anthropic.id]);
      expect(body.meta).toEqual({ page: 1, pageSize: 20, totalItems: 3, totalPages: 1 });
    });

    it('matches q against the name only, case-insensitively, after trimming (G-17)', async () => {
      await seedList();
      expect(await names('?q=%20ANTHROPIC%20')).toEqual(['Anthropic']);
      expect(await names('?q=o&sortBy=name&sortOrder=asc')).toEqual(['Anthropic', 'Google', 'OpenAI']);
      expect(await names('?q=')).toEqual(['Google', 'OpenAI', 'Anthropic']);
    });

    it('sorts by name and paginates with consistent meta', async () => {
      await seedList();
      const body = await list('?sortBy=name&sortOrder=desc&page=1&pageSize=2');
      expect(body.data.map((p) => p.name)).toEqual(['OpenAI', 'Google']);
      expect(body.meta).toEqual({ page: 1, pageSize: 2, totalItems: 3, totalPages: 2 });
    });

    it.each(['?isEnabled=true', '?sortBy=notes', '?sortOrder=up', '?page=0', `?q=${'x'.repeat(201)}`])(
      'rejects %s with 400 VALIDATION_ERROR',
      async (query) => {
        expectError(await call('GET', `/ai-providers${query}`), 400, 'VALIDATION_ERROR');
      },
    );
  });

  describe('PATCH /ai-providers/:providerId', () => {
    it('updates only the given fields and returns the latest representation', async () => {
      const provider = await createProvider({ name: 'Before', websiteUrl: 'https://example.com' });
      const body = expectResponse(
        await call('PATCH', `/ai-providers/${provider.id}`, { name: ' After ', notes: 'Catalog only.' }),
        200,
        aiProviderResponseSchema,
      );
      expect(body.data).toMatchObject({
        name: 'After',
        websiteUrl: 'https://example.com',
        notes: 'Catalog only.',
        createdAt: provider.createdAt,
      });
      expect(Date.parse(body.data.updatedAt)).toBeGreaterThanOrEqual(Date.parse(provider.updatedAt));
    });

    it('clears a nullable field with null or empty text', async () => {
      const provider = await createProvider({ name: 'P', websiteUrl: 'https://example.com', notes: 'N' });
      const body = expectResponse(
        await call('PATCH', `/ai-providers/${provider.id}`, { websiteUrl: null, notes: ' ' }),
        200,
        aiProviderResponseSchema,
      );
      expect(body.data).toMatchObject({ websiteUrl: null, notes: null });
    });

    it.each([
      ['an empty body', {}],
      ['a null name', { name: null }],
      ['a timestamp', { updatedAt: '2026-01-01T00:00:00.000Z' }],
    ])('rejects %s with 400 VALIDATION_ERROR', async (_case, payload) => {
      const provider = await createProvider({ name: 'P' });
      expectError(await call('PATCH', `/ai-providers/${provider.id}`, payload), 400, 'VALIDATION_ERROR');
    });

    it("answers 404 for an unknown, malformed or another owner's provider", async () => {
      const foreign = await db.aiProvider.create({ data: { ownerId: OTHER_OWNER, name: 'Theirs' } });
      expectError(await call('PATCH', `/ai-providers/${UNKNOWN_ID}`, { name: 'X' }), 404, 'RESOURCE_NOT_FOUND');
      expectError(await call('PATCH', '/ai-providers/nope', { name: 'X' }), 404, 'RESOURCE_NOT_FOUND');
      expectError(await call('PATCH', `/ai-providers/${foreign.id}`, { name: 'Mine' }), 404, 'RESOURCE_NOT_FOUND');
      expect((await db.aiProvider.findUnique({ where: { id: foreign.id } })).name).toBe('Theirs');
    });
  });

  it('has no detail or delete endpoint in v1 (contract §8.4)', async () => {
    const provider = await createProvider({ name: 'Keep' });
    expectError(await call('GET', `/ai-providers/${provider.id}`), 404, 'RESOURCE_NOT_FOUND');
    expectError(await call('DELETE', `/ai-providers/${provider.id}`), 404, 'RESOURCE_NOT_FOUND');
    expect(await db.aiProvider.findUnique({ where: { id: provider.id } })).not.toBeNull();
  });

  it('requires an authenticated actor', async () => {
    const anonymous = await createTestApp({ authAdapter: { authenticate: async () => null } });
    try {
      for (const [method, url] of [
        ['GET', '/ai-providers'],
        ['POST', '/ai-providers'],
        ['PATCH', `/ai-providers/${UNKNOWN_ID}`],
      ]) {
        const response = await anonymous.inject({ method, url: `/api/v1${url}`, payload: { name: 'X' } });
        expectError(response, 401, 'UNAUTHORIZED');
      }
    } finally {
      await anonymous.close();
    }
  });
});
