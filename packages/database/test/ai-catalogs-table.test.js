// The `ai_tools`, `ai_providers` and `ai_models` tables (architecture §8.1,
// §8.3) against the test database: columns, defaults, CHECK constraints, the
// RESTRICT foreign key, the one-preferred-model index and the list indexes.
import { AI_MODEL_LIMITS, AI_TOOL_CATEGORIES } from '@devpilot/contracts';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createDbClient } from '../src/index.js';
import { getTestDatabaseUrl } from '../src/testing.js';

const url = getTestDatabaseUrl();
// This file's own owners, so parallel test files never see its rows.
const OWNER_ID = '7ab1e000-0000-4000-8000-000000000003';
const OTHER_OWNER_ID = '7ab1e000-0000-4000-8000-000000000004';
const UUID_V4 = /^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/;

describe.skipIf(!url)('AI catalog tables', () => {
  const db = url ? createDbClient({ connectionString: url }) : undefined;
  const owners = { ownerId: { in: [OWNER_ID, OTHER_OWNER_ID] } };

  // Models first: the providers they reference cannot be deleted before them.
  const cleanUp = async () => {
    await db.aiModel.deleteMany({ where: owners });
    await db.aiProvider.deleteMany({ where: owners });
    await db.aiTool.deleteMany({ where: owners });
  };
  beforeEach(cleanUp);
  afterAll(async () => {
    if (db) await cleanUp();
    await db?.$disconnect();
  });

  const createTool = (data) => db.aiTool.create({ data: { ownerId: OWNER_ID, name: 'Tool', category: 'ide', ...data } });
  const createProvider = (data) => db.aiProvider.create({ data: { ownerId: OWNER_ID, name: 'Provider', ...data } });
  async function createModel(data = {}) {
    const providerId = data.providerId ?? (await createProvider({ ownerId: data.ownerId ?? OWNER_ID })).id;
    return db.aiModel.create({ data: { ownerId: OWNER_ID, name: 'Model', ...data, providerId } });
  }

  /** The definition of a constraint on a table, read from the catalog. */
  async function constraintDefinition(table, name) {
    const [{ definition }] = await db.$queryRawUnsafe(
      `SELECT pg_get_constraintdef(oid) AS definition FROM pg_constraint WHERE conrelid = $1::regclass AND conname = $2`,
      table,
      name,
    );
    return definition;
  }

  async function indexDefinitions(table) {
    const rows = await db.$queryRaw`SELECT indexdef FROM pg_indexes WHERE tablename = ${table}`;
    return rows.map((row) => row.indexdef);
  }

  describe('ai_tools', () => {
    it('creates an enabled tool with server defaults', async () => {
      const tool = await createTool({});
      expect(tool).toMatchObject({
        id: expect.stringMatching(UUID_V4),
        ownerId: OWNER_ID,
        description: null,
        websiteUrl: null,
        notes: null,
        isEnabled: true,
      });
      expect(tool.createdAt).toBeInstanceOf(Date);
      expect(tool.updatedAt).toBeInstanceOf(Date);
    });

    it('allows exactly the contract categories (CHECK matches AI_TOOL_CATEGORIES)', async () => {
      const definition = await constraintDefinition('ai_tools', 'ai_tools_category_check');
      const values = [...definition.matchAll(/'([^']+)'::/g)].map((m) => m[1]);
      expect(values.toSorted()).toEqual([...AI_TOOL_CATEGORIES].toSorted());
      for (const category of AI_TOOL_CATEGORIES) await expect(createTool({ category })).resolves.toBeTruthy();
      await expect(createTool({ category: 'browser' })).rejects.toThrow(/ai_tools_category_check/);
    });

    it('requires owner_id and category, and limits name to 100 characters', async () => {
      await expect(db.$executeRaw`
        INSERT INTO ai_tools (id, name, category, updated_at) VALUES (gen_random_uuid(), 't', 'ide', now())`)
        .rejects.toThrow(/owner_id/);
      await expect(db.$executeRaw`
        INSERT INTO ai_tools (id, owner_id, name, updated_at) VALUES (gen_random_uuid(), ${OWNER_ID}::uuid, 't', now())`)
        .rejects.toThrow(/category/);
      await expect(createTool({ name: 'x'.repeat(100) })).resolves.toBeTruthy();
      await expect(createTool({ name: 'x'.repeat(101) })).rejects.toThrow();
    });

    it('has the owner-scoped list index', async () => {
      expect(await indexDefinitions('ai_tools')).toContainEqual(expect.stringContaining('(owner_id, updated_at)'));
    });
  });

  describe('ai_providers', () => {
    it('creates a provider with server defaults and limits name to 100 characters', async () => {
      const provider = await createProvider({});
      expect(provider).toMatchObject({ id: expect.stringMatching(UUID_V4), ownerId: OWNER_ID, websiteUrl: null, notes: null });
      await expect(createProvider({ name: 'x'.repeat(100) })).resolves.toBeTruthy();
      await expect(createProvider({ name: 'x'.repeat(101) })).rejects.toThrow();
    });

    it('has the owner-scoped list index', async () => {
      expect(await indexDefinitions('ai_providers')).toContainEqual(expect.stringContaining('(owner_id, updated_at)'));
    });
  });

  describe('ai_models', () => {
    it('creates a model with server defaults: unknown prices, USD, not preferred', async () => {
      const model = await createModel();
      expect(model).toMatchObject({
        id: expect.stringMatching(UUID_V4),
        ownerId: OWNER_ID,
        modelKey: null,
        description: null,
        capabilities: [],
        contextWindow: null,
        inputPricePerMillion: null,
        outputPricePerMillion: null,
        currency: 'USD',
        notes: null,
        isPreferred: false,
      });
    });

    it('stores prices exactly as NUMERIC(14,6), and zero apart from unknown (G-18)', async () => {
      const model = await createModel({
        inputPricePerMillion: String(AI_MODEL_LIMITS.PRICE_MAX),
        outputPricePerMillion: '0',
      });
      expect(model.inputPricePerMillion.toFixed(6)).toBe('99999999.999999');
      expect(model.outputPricePerMillion.toFixed(6)).toBe('0.000000');
      const [{ input, output }] = await db.$queryRaw`
        SELECT input_price_per_million::text AS input, output_price_per_million::text AS output
        FROM ai_models WHERE id = ${model.id}::uuid`;
      expect({ input, output }).toEqual({ input: '99999999.999999', output: '0.000000' });
      await expect(createModel({ inputPricePerMillion: '100000000' })).rejects.toThrow();
    });

    it('rejects negative prices', async () => {
      await expect(createModel({ inputPricePerMillion: '-0.000001' })).rejects.toThrow(/ai_models_input_price_check/);
      await expect(createModel({ outputPricePerMillion: '-1' })).rejects.toThrow(/ai_models_output_price_check/);
    });

    it('requires a positive context window up to the INTEGER maximum (G-18)', async () => {
      await expect(createModel({ contextWindow: AI_MODEL_LIMITS.CONTEXT_WINDOW_MAX })).resolves.toBeTruthy();
      await expect(createModel({ contextWindow: 0 })).rejects.toThrow(/ai_models_context_window_check/);
      await expect(createModel({ contextWindow: -1 })).rejects.toThrow(/ai_models_context_window_check/);
    });

    it('accepts only three uppercase letters as currency (G-15)', async () => {
      await expect(createModel({ currency: 'EUR' })).resolves.toMatchObject({ currency: 'EUR' });
      for (const currency of ['usd', 'US', 'U1D']) {
        await expect(createModel({ currency }), currency).rejects.toThrow(/ai_models_currency_check/);
      }
      await expect(createModel({ currency: 'USDT' })).rejects.toThrow();
    });

    it('never stores null capabilities', async () => {
      const model = await createModel({ capabilities: ['reasoning', 'coding'] });
      expect(model.capabilities).toEqual(['reasoning', 'coding']);
      await expect(db.$executeRaw`UPDATE ai_models SET capabilities = NULL WHERE id = ${model.id}::uuid`)
        .rejects.toThrow(/ai_models_capabilities_check/);
    });

    it('limits name and model key to 120 characters', async () => {
      await expect(createModel({ name: 'x'.repeat(120), modelKey: 'k'.repeat(120) })).resolves.toBeTruthy();
      await expect(createModel({ name: 'x'.repeat(121) })).rejects.toThrow();
      await expect(createModel({ modelKey: 'k'.repeat(121) })).rejects.toThrow();
    });

    it('rejects an unknown provider', async () => {
      await expect(createModel({ providerId: '7ab1e000-0000-4000-8000-0000000000ff' })).rejects.toThrow(/ai_models_provider_id_fkey/);
    });

    it('refuses to delete a provider that has models (RESTRICT)', async () => {
      const model = await createModel();
      await expect(db.aiProvider.delete({ where: { id: model.providerId } })).rejects.toThrow();
      expect(await db.aiProvider.findUnique({ where: { id: model.providerId } })).not.toBeNull();
    });

    it('allows at most one preferred model per owner', async () => {
      const provider = await createProvider({});
      await createModel({ providerId: provider.id, isPreferred: true });
      await createModel({ providerId: provider.id });
      await createModel({ providerId: provider.id });
      await expect(createModel({ providerId: provider.id, isPreferred: true }))
        .rejects.toThrow(/ai_models_one_preferred_per_owner_key|Unique constraint/);
      // Another owner has its own preferred model.
      await expect(createModel({ ownerId: OTHER_OWNER_ID, isPreferred: true })).resolves.toBeTruthy();
    });

    it('switches the preferred model in one transaction', async () => {
      const provider = await createProvider({});
      const first = await createModel({ providerId: provider.id, isPreferred: true });
      const second = await createModel({ providerId: provider.id });
      await db.$transaction([
        db.aiModel.updateMany({ where: { ownerId: OWNER_ID, isPreferred: true }, data: { isPreferred: false } }),
        db.aiModel.update({ where: { id: second.id }, data: { isPreferred: true } }),
      ]);
      const preferred = await db.aiModel.findMany({ where: { ownerId: OWNER_ID, isPreferred: true } });
      expect(preferred.map((m) => m.id)).toEqual([second.id]);
      expect(await db.aiModel.findUnique({ where: { id: first.id } })).toMatchObject({ isPreferred: false });
    });

    it('has the provider, list and partial preferred indexes', async () => {
      const definitions = await indexDefinitions('ai_models');
      expect(definitions).toContainEqual(expect.stringContaining('(owner_id, provider_id)'));
      expect(definitions).toContainEqual(expect.stringContaining('(owner_id, updated_at)'));
      expect(definitions).toContainEqual(expect.stringMatching(
        /^CREATE UNIQUE INDEX ai_models_one_preferred_per_owner_key .*\(owner_id\) WHERE \(is_preferred = true\)$/,
      ));
    });
  });
});
