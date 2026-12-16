// AI Models endpoints (contract §7.5, §8.5, G-03, G-04, G-11, G-16–G-19)
// against the `_test` database, through the real app with an injected actor.
import { aiModelListResponseSchema, aiModelResponseSchema, errorResponseSchema } from '@devpilot/contracts';
import { createDbClient } from '@devpilot/database';
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';

import { createActor } from '../src/auth/actor.js';

import { createTestApp, TEST_DATABASE_URL } from './helpers.js';

// This file's own actors: no other test file sees their rows.
const OWNER = 'a1a00000-0000-4000-8000-000000000001';
const OTHER_OWNER = 'a1a00000-0000-4000-8000-000000000002';
const UNKNOWN_ID = 'a1a00000-0000-4000-8000-0000000000ff';

const actorAdapter = (id) => ({ authenticate: async () => createActor(id) });

describe.skipIf(!TEST_DATABASE_URL)('AI Models API', () => {
  const db = TEST_DATABASE_URL ? createDbClient({ connectionString: TEST_DATABASE_URL }) : undefined;
  let app;
  let provider;

  // Models first: the providers they reference cannot be deleted before them.
  const cleanUp = async () => {
    const owners = { ownerId: { in: [OWNER, OTHER_OWNER] } };
    await db.aiModel.deleteMany({ where: owners });
    await db.aiProvider.deleteMany({ where: owners });
  };

  beforeEach(async () => {
    await cleanUp();
    provider = await db.aiProvider.create({ data: { ownerId: OWNER, name: 'Anthropic' } });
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

  async function createModel(payload) {
    return expectResponse(
      await call('POST', '/ai-models', { providerId: provider.id, ...payload }),
      201,
      aiModelResponseSchema,
    ).data;
  }

  const preferredIds = async (ownerId = OWNER) =>
    (await db.aiModel.findMany({ where: { ownerId, isPreferred: true } })).map((model) => model.id);

  describe('POST /ai-models', () => {
    it('creates a model with defaults, owned by the actor', async () => {
      const model = await createModel({ name: '  Claude  ' });
      expect(model).toEqual({
        id: expect.any(String),
        providerId: provider.id,
        name: 'Claude',
        modelKey: null,
        description: null,
        capabilities: [],
        contextWindow: null,
        inputPricePerMillion: null,
        outputPricePerMillion: null,
        currency: 'USD',
        notes: null,
        isPreferred: false,
        createdAt: expect.any(String),
        updatedAt: expect.any(String),
      });
      expect((await db.aiModel.findUnique({ where: { id: model.id } })).ownerId).toBe(OWNER);
    });

    it('stores every editable field; prices round-trip exactly, zero stays zero (G-18)', async () => {
      const model = await createModel({
        name: 'Full',
        modelKey: ' full-1 ',
        description: '   ',
        capabilities: [' coding ', 'reasoning'],
        contextWindow: 2_147_483_647,
        inputPricePerMillion: 99_999_999.999999,
        outputPricePerMillion: 0,
        currency: ' EUR ',
        notes: 'User-maintained.',
      });
      expect(model).toMatchObject({
        modelKey: 'full-1',
        description: null,
        capabilities: ['coding', 'reasoning'],
        contextWindow: 2_147_483_647,
        inputPricePerMillion: 99_999_999.999999,
        outputPricePerMillion: 0,
        currency: 'EUR',
        notes: 'User-maintained.',
      });
      const fetched = expectResponse(await call('GET', `/ai-models/${model.id}`), 200, aiModelResponseSchema);
      expect(fetched.data).toEqual(model);
      expect(await createModel({ name: 'Small', inputPricePerMillion: 0.000001 })).toMatchObject({
        inputPricePerMillion: 0.000001,
      });
    });

    it.each([
      ['a missing name', { name: undefined }],
      ['a whitespace-only name', { name: '   ' }],
      ['a name over 120 characters', { name: 'x'.repeat(121) }],
      ['a negative price', { inputPricePerMillion: -1 }],
      ['a price with 7 decimal places', { outputPricePerMillion: 0.0000001 }],
      ['a price above 99,999,999.999999', { inputPricePerMillion: 100_000_000 }],
      ['a zero context window', { contextWindow: 0 }],
      ['a context window above 2,147,483,647', { contextWindow: 2_147_483_648 }],
      ['a fractional context window', { contextWindow: 1.5 }],
      ['a lowercase currency', { currency: 'usd' }],
      ['a null currency', { currency: null }],
      ['duplicate capabilities', { capabilities: ['coding', ' coding'] }],
      ['an owner', { ownerId: OTHER_OWNER }],
      ['an API key field', { apiKey: 'secret' }],
    ])('rejects %s with 400 VALIDATION_ERROR (G-18, G-19)', async (_case, payload) => {
      expectError(
        await call('POST', '/ai-models', { providerId: provider.id, name: 'X', ...payload }),
        400,
        'VALIDATION_ERROR',
      );
      expect(await db.aiModel.count({ where: { ownerId: OWNER } })).toBe(0);
    });

    it('rejects a missing providerId with 400 VALIDATION_ERROR', async () => {
      expectError(await call('POST', '/ai-models', { name: 'X' }), 400, 'VALIDATION_ERROR');
    });

    it("answers 404 PROVIDER_NOT_FOUND for an unknown, malformed or another owner's provider", async () => {
      const foreign = await db.aiProvider.create({ data: { ownerId: OTHER_OWNER, name: 'Theirs' } });
      for (const providerId of [UNKNOWN_ID, 'nope', foreign.id]) {
        expectError(await call('POST', '/ai-models', { providerId, name: 'X' }), 404, 'PROVIDER_NOT_FOUND');
      }
      expect(await db.aiModel.count({ where: { ownerId: { in: [OWNER, OTHER_OWNER] } } })).toBe(0);
    });

    it('creating a preferred model clears the previous one (contract §7.5)', async () => {
      const first = await createModel({ name: 'First', isPreferred: true });
      const second = await createModel({ name: 'Second', isPreferred: true });
      expect(await preferredIds()).toEqual([second.id]);
      expect((await call('GET', `/ai-models/${first.id}`)).json().data.isPreferred).toBe(false);
    });

    it("leaves the preferred model alone when the create fails, and another owner's always", async () => {
      const mine = await createModel({ name: 'Mine', isPreferred: true });
      const theirs = await db.aiModel.create({
        data: { ownerId: OTHER_OWNER, providerId: (await db.aiProvider.create({ data: { ownerId: OTHER_OWNER, name: 'P' } })).id, name: 'Theirs', isPreferred: true },
      });
      expectError(
        await call('POST', '/ai-models', { providerId: UNKNOWN_ID, name: 'X', isPreferred: true }),
        404,
        'PROVIDER_NOT_FOUND',
      );
      expect(await preferredIds()).toEqual([mine.id]);
      await createModel({ name: 'New', isPreferred: true });
      expect(await preferredIds(OTHER_OWNER)).toEqual([theirs.id]);
    });

    it('keeps explicit null prices as null, apart from zero, through create, read and list', async () => {
      const unknown = await createModel({ name: 'Unknown', inputPricePerMillion: null, outputPricePerMillion: null });
      const free = await createModel({ name: 'Free', inputPricePerMillion: 0, outputPricePerMillion: 0 });
      const prices = (model) => [model.inputPricePerMillion, model.outputPricePerMillion];

      expect(prices(unknown)).toEqual([null, null]);
      expect(prices(free)).toEqual([0, 0]);
      const fetched = expectResponse(await call('GET', `/ai-models/${unknown.id}`), 200, aiModelResponseSchema).data;
      expect(prices(fetched)).toEqual([null, null]);
      const listed = expectResponse(await call('GET', '/ai-models?sortBy=name&sortOrder=asc'), 200, aiModelListResponseSchema).data;
      expect(listed.map((model) => [model.name, ...prices(model)])).toEqual([
        ['Free', 0, 0],
        ['Unknown', null, null],
      ]);
      const stored = await db.aiModel.findUnique({ where: { id: unknown.id } });
      expect([stored.inputPricePerMillion, stored.outputPricePerMillion]).toEqual([null, null]);
    });

    it('serializes concurrent preferred switches: exactly one model stays preferred', async () => {
      const responses = await Promise.all(
        Array.from({ length: 6 }, (_, index) =>
          call('POST', '/ai-models', { providerId: provider.id, name: `M${index}`, isPreferred: true }),
        ),
      );
      for (const response of responses) expect(response.statusCode, response.body).toBe(201);
      expect(await preferredIds()).toHaveLength(1);
    });
  });

  describe('GET /ai-models', () => {
    async function seedList() {
      const other = await db.aiProvider.create({ data: { ownerId: OWNER, name: 'OpenAI' } });
      const opus = await createModel({ name: 'Claude Opus', modelKey: 'claude-opus', isPreferred: true });
      const sonnet = await createModel({ name: 'Claude Sonnet', modelKey: 'claude-sonnet' });
      const gpt = await createModel({ providerId: other.id, name: 'GPT', modelKey: 'gpt-x', description: 'claude' });
      for (const [model, minute] of [[opus, 1], [sonnet, 2], [gpt, 3]]) {
        await db.aiModel.update({ where: { id: model.id }, data: { updatedAt: new Date(`2026-12-01T10:0${minute}:00.000Z`) } });
      }
      const foreignProvider = await db.aiProvider.create({ data: { ownerId: OTHER_OWNER, name: 'Theirs' } });
      await db.aiModel.create({ data: { ownerId: OTHER_OWNER, providerId: foreignProvider.id, name: 'Claude of someone else' } });
      return { other, opus, sonnet, gpt, foreignProvider };
    }

    const list = async (query = '') =>
      expectResponse(await call('GET', `/ai-models${query}`), 200, aiModelListResponseSchema);
    const names = async (query) => (await list(query)).data.map((m) => m.name);

    it("lists the actor's models, most recently updated first (G-03)", async () => {
      const { opus, sonnet, gpt } = await seedList();
      const body = await list();
      expect(body.data.map((m) => m.id)).toEqual([gpt.id, sonnet.id, opus.id]);
      expect(body.meta).toEqual({ page: 1, pageSize: 20, totalItems: 3, totalPages: 1 });
    });

    it('matches q against name or model key, case-insensitively, after trimming (G-17)', async () => {
      await seedList();
      expect(await names('?q=%20CLAUDE%20&sortBy=name&sortOrder=asc')).toEqual(['Claude Opus', 'Claude Sonnet']);
      expect(await names('?q=gpt-')).toEqual(['GPT']);
      expect(await names('?q=')).toEqual(['GPT', 'Claude Sonnet', 'Claude Opus']);
    });

    it('filters by providerId and isPreferred, combined with AND (G-11)', async () => {
      const { other } = await seedList();
      expect(await names(`?providerId=${provider.id}`)).toEqual(['Claude Sonnet', 'Claude Opus']);
      expect(await names(`?providerId=${other.id}`)).toEqual(['GPT']);
      expect(await names('?isPreferred=true')).toEqual(['Claude Opus']);
      expect(await names(`?isPreferred=false&providerId=${provider.id}`)).toEqual(['Claude Sonnet']);
      expect(await names(`?isPreferred=true&providerId=${other.id}`)).toEqual([]);
    });

    it("lists an own provider with no models as empty, not PROVIDER_NOT_FOUND", async () => {
      await seedList();
      const empty = await db.aiProvider.create({ data: { ownerId: OWNER, name: 'Empty' } });
      const body = await list(`?providerId=${empty.id}`);
      expect(body).toEqual({ data: [], meta: { page: 1, pageSize: 20, totalItems: 0, totalPages: 0 } });
    });

    it('sorts by name and paginates with consistent meta', async () => {
      await seedList();
      const body = await list('?sortBy=name&sortOrder=desc&page=1&pageSize=2');
      expect(body.data.map((m) => m.name)).toEqual(['GPT', 'Claude Sonnet']);
      expect(body.meta).toEqual({ page: 1, pageSize: 2, totalItems: 3, totalPages: 2 });
    });

    it("answers 404 PROVIDER_NOT_FOUND for an unknown, malformed or another owner's providerId", async () => {
      const { foreignProvider } = await seedList();
      for (const providerId of [UNKNOWN_ID, 'nope', foreignProvider.id]) {
        expectError(await call('GET', `/ai-models?providerId=${providerId}`), 404, 'PROVIDER_NOT_FOUND');
      }
    });

    it.each(['?isPreferred=yes', '?isPreferred=1', '?sortBy=contextWindow', '?sortOrder=up', '?page=0', `?q=${'x'.repeat(201)}`])(
      'rejects %s with 400 VALIDATION_ERROR',
      async (query) => {
        expectError(await call('GET', `/ai-models${query}`), 400, 'VALIDATION_ERROR');
      },
    );
  });

  describe('GET /ai-models/:modelId', () => {
    it("answers 404 for an unknown, malformed or another owner's model", async () => {
      const foreignProvider = await db.aiProvider.create({ data: { ownerId: OTHER_OWNER, name: 'Theirs' } });
      const foreign = await db.aiModel.create({ data: { ownerId: OTHER_OWNER, providerId: foreignProvider.id, name: 'Theirs' } });
      for (const id of [UNKNOWN_ID, 'nope', foreign.id]) {
        expectError(await call('GET', `/ai-models/${id}`), 404, 'RESOURCE_NOT_FOUND');
      }
    });
  });

  describe('PATCH /ai-models/:modelId', () => {
    it('updates only the given fields and returns the latest representation', async () => {
      const model = await createModel({ name: 'Before', modelKey: 'before', inputPricePerMillion: 3 });
      const other = await db.aiProvider.create({ data: { ownerId: OWNER, name: 'Other' } });
      const body = expectResponse(
        await call('PATCH', `/ai-models/${model.id}`, {
          providerId: other.id,
          name: ' After ',
          capabilities: ['vision'],
          outputPricePerMillion: 15.5,
        }),
        200,
        aiModelResponseSchema,
      );
      expect(body.data).toMatchObject({
        providerId: other.id,
        name: 'After',
        modelKey: 'before',
        capabilities: ['vision'],
        inputPricePerMillion: 3,
        outputPricePerMillion: 15.5,
        createdAt: model.createdAt,
      });
      expect(Date.parse(body.data.updatedAt)).toBeGreaterThanOrEqual(Date.parse(model.updatedAt));
    });

    it('clears a price with null: unknown, not zero', async () => {
      const model = await createModel({ name: 'P', inputPricePerMillion: 1, contextWindow: 1000, notes: 'N' });
      const body = expectResponse(
        await call('PATCH', `/ai-models/${model.id}`, { inputPricePerMillion: null, contextWindow: null, notes: ' ' }),
        200,
        aiModelResponseSchema,
      );
      expect(body.data).toMatchObject({ inputPricePerMillion: null, contextWindow: null, notes: null });
    });

    it('making a model preferred clears the previous one; unsetting leaves none', async () => {
      const first = await createModel({ name: 'First', isPreferred: true });
      const second = await createModel({ name: 'Second' });
      const body = expectResponse(
        await call('PATCH', `/ai-models/${second.id}`, { isPreferred: true }),
        200,
        aiModelResponseSchema,
      );
      expect(body.data.isPreferred).toBe(true);
      expect(await preferredIds()).toEqual([second.id]);
      expectResponse(await call('PATCH', `/ai-models/${second.id}`, { isPreferred: true }), 200, aiModelResponseSchema);
      expect(await preferredIds()).toEqual([second.id]);
      expectResponse(await call('PATCH', `/ai-models/${second.id}`, { isPreferred: false }), 200, aiModelResponseSchema);
      expect(await preferredIds()).toEqual([]);
      expect((await call('GET', `/ai-models/${first.id}`)).json().data.isPreferred).toBe(false);
    });

    it('one preferred model per owner, across providers, not one per provider', async () => {
      const other = await db.aiProvider.create({ data: { ownerId: OWNER, name: 'OpenAI' } });
      const first = await createModel({ name: 'First', isPreferred: true });
      const second = await createModel({ providerId: other.id, name: 'Second' });
      expectResponse(await call('PATCH', `/ai-models/${second.id}`, { isPreferred: true }), 200, aiModelResponseSchema);
      expect(await preferredIds()).toEqual([second.id]);

      // Moving the preferred model to the other provider keeps it the only one.
      expectResponse(await call('PATCH', `/ai-models/${second.id}`, { providerId: provider.id }), 200, aiModelResponseSchema);
      expect(await preferredIds()).toEqual([second.id]);
      const preferred = expectResponse(await call('GET', '/ai-models?isPreferred=true'), 200, aiModelListResponseSchema);
      expect(preferred.data.map((model) => model.id)).toEqual([second.id]);
      expect((await call('GET', `/ai-models/${first.id}`)).json().data.isPreferred).toBe(false);
    });

    it('a failed PATCH keeps the previous preferred model', async () => {
      const preferred = await createModel({ name: 'Preferred', isPreferred: true });
      const other = await createModel({ name: 'Other' });
      expectError(
        await call('PATCH', `/ai-models/${other.id}`, { isPreferred: true, providerId: UNKNOWN_ID }),
        404,
        'PROVIDER_NOT_FOUND',
      );
      expectError(await call('PATCH', `/ai-models/${UNKNOWN_ID}`, { isPreferred: true }), 404, 'RESOURCE_NOT_FOUND');
      expect(await preferredIds()).toEqual([preferred.id]);
    });

    it.each([
      ['an empty body', {}],
      ['a null name', { name: null }],
      ['a null providerId', { providerId: null }],
      ['a null capabilities', { capabilities: null }],
      ['a price with 7 decimal places', { inputPricePerMillion: 1.0000001 }],
      ['a timestamp', { updatedAt: '2026-01-01T00:00:00.000Z' }],
    ])('rejects %s with 400 VALIDATION_ERROR', async (_case, payload) => {
      const model = await createModel({ name: 'M' });
      expectError(await call('PATCH', `/ai-models/${model.id}`, payload), 400, 'VALIDATION_ERROR');
    });

    it('answers 404 PROVIDER_NOT_FOUND for a changed provider that is not the actor\'s', async () => {
      const model = await createModel({ name: 'M' });
      const foreign = await db.aiProvider.create({ data: { ownerId: OTHER_OWNER, name: 'Theirs' } });
      for (const providerId of [UNKNOWN_ID, 'nope', foreign.id]) {
        expectError(await call('PATCH', `/ai-models/${model.id}`, { providerId }), 404, 'PROVIDER_NOT_FOUND');
      }
      expect((await db.aiModel.findUnique({ where: { id: model.id } })).providerId).toBe(provider.id);
    });

    it("answers 404 for an unknown, malformed or another owner's model, before checking the provider", async () => {
      const foreignProvider = await db.aiProvider.create({ data: { ownerId: OTHER_OWNER, name: 'Theirs' } });
      const foreign = await db.aiModel.create({
        data: { ownerId: OTHER_OWNER, providerId: foreignProvider.id, name: 'Theirs', isPreferred: true },
      });
      for (const id of [UNKNOWN_ID, 'nope', foreign.id]) {
        expectError(await call('PATCH', `/ai-models/${id}`, { name: 'X', providerId: UNKNOWN_ID }), 404, 'RESOURCE_NOT_FOUND');
      }
      await createModel({ name: 'Mine', isPreferred: true });
      expectError(await call('PATCH', `/ai-models/${foreign.id}`, { name: 'Mine' }), 404, 'RESOURCE_NOT_FOUND');
      const stored = await db.aiModel.findUnique({ where: { id: foreign.id } });
      expect(stored).toMatchObject({ name: 'Theirs', isPreferred: true });
    });
  });

  it('has no delete endpoint in v1', async () => {
    const model = await createModel({ name: 'Keep' });
    expectError(await call('DELETE', `/ai-models/${model.id}`), 404, 'RESOURCE_NOT_FOUND');
    expect(await db.aiModel.findUnique({ where: { id: model.id } })).not.toBeNull();
  });

  it('requires an authenticated actor', async () => {
    const anonymous = await createTestApp({ authAdapter: { authenticate: async () => null } });
    try {
      for (const [method, url] of [
        ['GET', '/ai-models'],
        ['POST', '/ai-models'],
        ['GET', `/ai-models/${UNKNOWN_ID}`],
        ['PATCH', `/ai-models/${UNKNOWN_ID}`],
      ]) {
        const response = await anonymous.inject({ method, url: `/api/v1${url}`, payload: { name: 'X' } });
        expectError(response, 401, 'UNAUTHORIZED');
      }
    } finally {
      await anonymous.close();
    }
  });
});
