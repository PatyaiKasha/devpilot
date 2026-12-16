// AI catalogs (contract §7.3–§7.5, §8.3–§8.5, G-03, G-04, G-11, G-15–G-18).
import { describe, expect, it } from 'vitest';

import {
  AI_MODEL_LIMITS,
  AI_TOOL_CATEGORIES,
  aiModelIdParamsSchema,
  aiModelListResponseSchema,
  aiModelResponseSchema,
  aiModelSchema,
  aiProviderIdParamsSchema,
  aiProviderListResponseSchema,
  aiProviderResponseSchema,
  aiProviderSchema,
  aiToolIdParamsSchema,
  aiToolListResponseSchema,
  aiToolResponseSchema,
  aiToolSchema,
  createAiModelInputSchema,
  createAiProviderInputSchema,
  createAiToolInputSchema,
  listAiModelsQuerySchema,
  listAiProvidersQuerySchema,
  listAiToolsQuerySchema,
  updateAiModelInputSchema,
  updateAiProviderInputSchema,
  updateAiToolInputSchema,
} from '../src/index.js';

const ok = (schema, value) => schema.safeParse(value).success;
const without = (object, key) => Object.fromEntries(Object.entries(object).filter(([name]) => name !== key));
const meta = { page: 1, pageSize: 20, totalItems: 1, totalPages: 1 };

// Contract examples (§7.3–§7.5).
const tool = {
  id: 'tool_01J',
  name: 'Cursor',
  description: 'AI-powered code editor.',
  websiteUrl: 'https://cursor.com',
  category: 'ide',
  notes: null,
  isEnabled: true,
  createdAt: '2026-12-13T10:00:00.000Z',
  updatedAt: '2026-12-13T10:00:00.000Z',
};

const provider = {
  id: 'provider_01J',
  name: 'OpenAI',
  websiteUrl: 'https://openai.com',
  notes: null,
  createdAt: '2026-12-13T10:00:00.000Z',
  updatedAt: '2026-12-13T10:00:00.000Z',
};

const model = {
  id: 'model_01J',
  providerId: 'provider_01J',
  name: 'Example Model',
  modelKey: 'example-model',
  description: null,
  capabilities: ['reasoning', 'coding'],
  contextWindow: 128000,
  inputPricePerMillion: null,
  outputPricePerMillion: null,
  currency: 'USD',
  notes: null,
  isPreferred: false,
  createdAt: '2026-12-13T10:00:00.000Z',
  updatedAt: '2026-12-13T10:00:00.000Z',
};

describe('aiToolSchema (contract §7.3)', () => {
  it('accepts the contract example', () => {
    expect(aiToolSchema.parse(tool)).toEqual(tool);
  });

  it.each(Object.keys(tool))('requires %s', (key) => {
    expect(ok(aiToolSchema, without(tool, key))).toBe(false);
  });

  it.each(['description', 'websiteUrl', 'notes'])('allows null %s', (key) => {
    expect(ok(aiToolSchema, { ...tool, [key]: null })).toBe(true);
  });

  it.each(['name', 'category', 'isEnabled', 'createdAt'])('rejects null %s', (key) => {
    expect(ok(aiToolSchema, { ...tool, [key]: null })).toBe(false);
  });

  it.each(AI_TOOL_CATEGORIES)('accepts category %s', (category) => {
    expect(ok(aiToolSchema, { ...tool, category })).toBe(true);
  });

  it.each([
    ['unknown category', { category: 'editor' }],
    ['category in another case', { category: 'IDE' }],
    ['leaked ownerId', { ownerId: 'u1' }],
    ['an API key', { apiKey: 'sk-secret' }],
    ['integration status', { connectionStatus: 'connected' }],
    ['non-HTTP URL', { websiteUrl: 'ftp://cursor.com' }],
    ['string isEnabled', { isEnabled: 'true' }],
  ])('rejects %s', (_, change) => {
    expect(ok(aiToolSchema, { ...tool, ...change })).toBe(false);
  });

  it('wraps in the success and list envelopes', () => {
    expect(ok(aiToolResponseSchema, { data: tool })).toBe(true);
    expect(ok(aiToolListResponseSchema, { data: [tool], meta })).toBe(true);
    expect(ok(aiToolListResponseSchema, { data: [tool] })).toBe(false);
  });
});

describe('createAiToolInputSchema / updateAiToolInputSchema', () => {
  it('requires name and category and fills defaults', () => {
    expect(createAiToolInputSchema.parse({ name: 'Cursor', category: 'ide' })).toEqual({
      name: 'Cursor',
      description: null,
      websiteUrl: null,
      category: 'ide',
      notes: null,
      isEnabled: true,
    });
  });

  it('trims text and keeps isEnabled false', () => {
    expect(
      createAiToolInputSchema.parse({
        name: '  Cursor ',
        description: ' Editor ',
        websiteUrl: ' https://cursor.com ',
        category: 'ide',
        notes: '\nDaily driver\n',
        isEnabled: false,
      }),
    ).toEqual({
      name: 'Cursor',
      description: 'Editor',
      websiteUrl: 'https://cursor.com',
      category: 'ide',
      notes: 'Daily driver',
      isEnabled: false,
    });
  });

  it.each(['description', 'websiteUrl', 'notes'])('stores an empty or blank %s as null (G-16)', (key) => {
    expect(createAiToolInputSchema.parse({ name: 'T', category: 'other', [key]: '  ' })[key]).toBeNull();
  });

  it.each([
    ['no name', { name: undefined }],
    ['no category', { category: undefined }],
    ['whitespace-only name', { name: '   ' }],
    ['name over 100', { name: 'a'.repeat(101) }],
    ['description over 1,000', { description: 'a'.repeat(1001) }],
    ['notes over 5,000', { notes: 'a'.repeat(5001) }],
    ['unknown category', { category: 'ai' }],
    ['non-URL websiteUrl', { websiteUrl: 'cursor.com' }],
    ['javascript: websiteUrl', { websiteUrl: 'javascript:alert(1)' }],
    ['null isEnabled', { isEnabled: null }],
    ['string isEnabled', { isEnabled: 'false' }],
    ['id', { id: 'tool_1' }],
    ['updatedAt', { updatedAt: '2026-12-13T10:00:00.000Z' }],
    ['unknown field', { apiKey: 'sk-secret' }],
  ])('rejects %s', (_, change) => {
    expect(ok(createAiToolInputSchema, { name: 'Cursor', category: 'ide', ...change })).toBe(false);
  });

  it('accepts a partial PATCH and requires at least one field', () => {
    expect(updateAiToolInputSchema.parse({ isEnabled: false })).toEqual({ isEnabled: false });
    expect(updateAiToolInputSchema.parse({ description: '' })).toEqual({ description: null });
    expect(ok(updateAiToolInputSchema, {})).toBe(false);
  });

  it.each([
    ['null name', { name: null }],
    ['null category', { category: null }],
    ['null isEnabled', { isEnabled: null }],
    ['unknown field', { status: 'connected' }],
  ])('PATCH rejects %s', (_, body) => {
    expect(ok(updateAiToolInputSchema, body)).toBe(false);
  });
});

describe('listAiToolsQuerySchema (contract §8.3)', () => {
  it('defaults to page 1, size 20, updatedAt desc (G-03)', () => {
    expect(listAiToolsQuerySchema.parse({})).toEqual({
      page: 1,
      pageSize: 20,
      sortBy: 'updatedAt',
      sortOrder: 'desc',
    });
  });

  it('parses every filter', () => {
    expect(
      listAiToolsQuerySchema.parse({ q: ' cur ', category: 'ide', isEnabled: 'false', sortBy: 'name', sortOrder: 'asc' }),
    ).toMatchObject({ q: 'cur', category: 'ide', isEnabled: false, sortBy: 'name', sortOrder: 'asc' });
    expect(listAiToolsQuerySchema.parse({ isEnabled: 'true' }).isEnabled).toBe(true);
    expect(listAiToolsQuerySchema.parse({ q: '  ' }).q).toBeUndefined();
  });

  it.each([
    ['isEnabled=1 (G-11)', { isEnabled: '1' }],
    ['isEnabled=yes (G-11)', { isEnabled: 'yes' }],
    ['isEnabled=TRUE (G-11)', { isEnabled: 'TRUE' }],
    ['isEnabled empty (G-11)', { isEnabled: '' }],
    ['unknown category', { category: 'editor' }],
    ['sortBy category', { sortBy: 'category' }],
    ['q over 200 (G-17)', { q: 'a'.repeat(201) }],
    ['unknown parameter', { providerId: 'p1' }],
  ])('rejects %s', (_, query) => {
    expect(ok(listAiToolsQuerySchema, query)).toBe(false);
  });

  it('takes the tool ID from the path', () => {
    expect(aiToolIdParamsSchema.parse({ toolId: 'tool_1' })).toEqual({ toolId: 'tool_1' });
    expect(ok(aiToolIdParamsSchema, { toolId: '' })).toBe(false);
  });
});

describe('aiProviderSchema (contract §7.4)', () => {
  it('accepts the contract example', () => {
    expect(aiProviderSchema.parse(provider)).toEqual(provider);
  });

  it.each(Object.keys(provider))('requires %s', (key) => {
    expect(ok(aiProviderSchema, without(provider, key))).toBe(false);
  });

  it.each([
    ['leaked ownerId', { ownerId: 'u1' }],
    ['a credential', { apiKey: 'sk-secret' }],
    ['a description (not a provider field)', { description: 'LLMs' }],
    ['notes over 2,000', { notes: 'a'.repeat(2001) }],
    ['null name', { name: null }],
  ])('rejects %s', (_, change) => {
    expect(ok(aiProviderSchema, { ...provider, ...change })).toBe(false);
  });

  it('wraps in the success and list envelopes', () => {
    expect(ok(aiProviderResponseSchema, { data: provider })).toBe(true);
    expect(ok(aiProviderListResponseSchema, { data: [provider], meta })).toBe(true);
  });
});

describe('createAiProviderInputSchema / updateAiProviderInputSchema', () => {
  it('requires only name, trimmed, and fills defaults', () => {
    expect(createAiProviderInputSchema.parse({ name: ' OpenAI ' })).toEqual({
      name: 'OpenAI',
      websiteUrl: null,
      notes: null,
    });
  });

  it.each([
    ['no name', {}],
    ['whitespace-only name', { name: ' ' }],
    ['name over 100', { name: 'a'.repeat(101) }],
    ['notes over 2,000', { name: 'P', notes: 'a'.repeat(2001) }],
    ['non-HTTP URL', { name: 'P', websiteUrl: 'mailto:a@example.com' }],
    ['an API key', { name: 'P', apiKey: 'sk-secret' }],
  ])('rejects %s', (_, body) => {
    expect(ok(createAiProviderInputSchema, body)).toBe(false);
  });

  it('accepts a partial PATCH and requires at least one field', () => {
    expect(updateAiProviderInputSchema.parse({ websiteUrl: '' })).toEqual({ websiteUrl: null });
    expect(ok(updateAiProviderInputSchema, {})).toBe(false);
    expect(ok(updateAiProviderInputSchema, { name: null })).toBe(false);
  });
});

describe('listAiProvidersQuerySchema (contract §8.4)', () => {
  it('defaults to updatedAt desc and accepts q and sort', () => {
    expect(listAiProvidersQuerySchema.parse({})).toEqual({ page: 1, pageSize: 20, sortBy: 'updatedAt', sortOrder: 'desc' });
    expect(listAiProvidersQuerySchema.parse({ q: 'open', sortBy: 'createdAt' })).toMatchObject({
      q: 'open',
      sortBy: 'createdAt',
    });
  });

  it.each([{ isEnabled: 'true' }, { sortBy: 'websiteUrl' }, { pageSize: '101' }])('rejects %o', (query) => {
    expect(ok(listAiProvidersQuerySchema, query)).toBe(false);
  });

  it('takes the provider ID from the path', () => {
    expect(aiProviderIdParamsSchema.parse({ providerId: 'p1' })).toEqual({ providerId: 'p1' });
  });
});

describe('aiModelSchema (contract §7.5)', () => {
  it('accepts the contract example, with unknown (null) prices', () => {
    expect(aiModelSchema.parse(model)).toEqual(model);
  });

  it.each(Object.keys(model))('requires %s', (key) => {
    expect(ok(aiModelSchema, without(model, key))).toBe(false);
  });

  it('keeps a zero price distinct from an unknown (null) one', () => {
    const free = aiModelSchema.parse({ ...model, inputPricePerMillion: 0, outputPricePerMillion: 0 });
    expect(free.inputPricePerMillion).toBe(0);
    expect(aiModelSchema.parse(model).inputPricePerMillion).toBeNull();
  });

  it.each(['modelKey', 'description', 'contextWindow', 'inputPricePerMillion', 'outputPricePerMillion', 'notes'])(
    'allows null %s',
    (key) => {
      expect(ok(aiModelSchema, { ...model, [key]: null })).toBe(true);
    },
  );

  it.each(['providerId', 'name', 'capabilities', 'currency', 'isPreferred'])('rejects null %s', (key) => {
    expect(ok(aiModelSchema, { ...model, [key]: null })).toBe(false);
  });

  it.each([
    ['negative price', { inputPricePerMillion: -1 }],
    ['price as a string', { outputPricePerMillion: '2.50' }],
    ['price over the bound (G-18)', { inputPricePerMillion: 100_000_000 }],
    ['zero contextWindow', { contextWindow: 0 }],
    ['fractional contextWindow', { contextWindow: 1.5 }],
    ['contextWindow over INTEGER (G-18)', { contextWindow: 2_147_483_648 }],
    ['lower-case currency (G-15)', { currency: 'usd' }],
    ['leaked ownerId', { ownerId: 'u1' }],
  ])('rejects %s', (_, change) => {
    expect(ok(aiModelSchema, { ...model, ...change })).toBe(false);
  });

  it('wraps in the success and list envelopes', () => {
    expect(ok(aiModelResponseSchema, { data: model })).toBe(true);
    expect(ok(aiModelListResponseSchema, { data: [model], meta })).toBe(true);
  });
});

describe('createAiModelInputSchema', () => {
  const minimal = { providerId: 'provider_01J', name: 'Example Model' };

  it('requires providerId and name and fills defaults: unknown prices are null, not 0', () => {
    expect(createAiModelInputSchema.parse(minimal)).toEqual({
      providerId: 'provider_01J',
      name: 'Example Model',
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

  it('keeps a zero price as 0 and an explicit null as null', () => {
    const parsed = createAiModelInputSchema.parse({ ...minimal, inputPricePerMillion: 0, outputPricePerMillion: null });
    expect(parsed.inputPricePerMillion).toBe(0);
    expect(parsed.outputPricePerMillion).toBeNull();
  });

  it('trims text, capabilities and currency', () => {
    expect(
      createAiModelInputSchema.parse({
        ...minimal,
        name: ' Example Model ',
        modelKey: ' example-model ',
        capabilities: [' reasoning ', 'coding'],
        currency: ' EUR ',
      }),
    ).toMatchObject({ name: 'Example Model', modelKey: 'example-model', capabilities: ['reasoning', 'coding'], currency: 'EUR' });
  });

  it.each(['modelKey', 'description', 'notes'])('stores an empty or blank %s as null (G-16)', (key) => {
    expect(createAiModelInputSchema.parse({ ...minimal, [key]: ' ' })[key]).toBeNull();
  });

  it.each([
    ['the largest price', AI_MODEL_LIMITS.PRICE_MAX],
    ['6 decimal places', 0.000001],
    ['a typical price', 2.5],
    ['an integer price', 15],
  ])('accepts %s (G-18)', (_, price) => {
    expect(createAiModelInputSchema.parse({ ...minimal, inputPricePerMillion: price }).inputPricePerMillion).toBe(price);
  });

  it('accepts the largest contextWindow (G-18)', () => {
    expect(ok(createAiModelInputSchema, { ...minimal, contextWindow: AI_MODEL_LIMITS.CONTEXT_WINDOW_MAX })).toBe(true);
  });

  it.each([
    ['no providerId', { providerId: undefined }],
    ['null providerId', { providerId: null }],
    ['no name', { name: undefined }],
    ['whitespace-only name', { name: '  ' }],
    ['name over 120', { name: 'a'.repeat(121) }],
    ['modelKey over 120', { modelKey: 'a'.repeat(121) }],
    ['description over 2,000', { description: 'a'.repeat(2001) }],
    ['notes over 5,000', { notes: 'a'.repeat(5001) }],
    ['duplicate capabilities (G-04)', { capabilities: ['coding', ' coding '] }],
    ['21 capabilities (G-04)', { capabilities: Array.from({ length: 21 }, (_, i) => `c${i}`) }],
    ['capability over 50 (G-04)', { capabilities: ['a'.repeat(51)] }],
    ['negative price', { inputPricePerMillion: -0.01 }],
    ['price as a string', { inputPricePerMillion: '2.5' }],
    ['NaN price', { outputPricePerMillion: Number.NaN }],
    ['infinite price', { outputPricePerMillion: Number.POSITIVE_INFINITY }],
    ['7 decimal places (G-18)', { inputPricePerMillion: 0.1234567 }],
    ['a float sum with a binary tail (G-18)', { inputPricePerMillion: 0.1 + 0.2 }],
    ['a tiny price in exponent form (G-18)', { outputPricePerMillion: 1e-7 }],
    ['price over 99,999,999.999999 (G-18)', { inputPricePerMillion: 100_000_000 }],
    ['zero contextWindow', { contextWindow: 0 }],
    ['negative contextWindow', { contextWindow: -1 }],
    ['fractional contextWindow', { contextWindow: 1000.5 }],
    ['contextWindow over 2,147,483,647 (G-18)', { contextWindow: 2_147_483_648 }],
    ['lower-case currency (G-15)', { currency: 'usd' }],
    ['two-letter currency (G-15)', { currency: 'US' }],
    ['four-letter currency (G-15)', { currency: 'USDT' }],
    ['currency symbol (G-15)', { currency: '$' }],
    ['null currency', { currency: null }],
    ['string isPreferred', { isPreferred: 'true' }],
    ['id', { id: 'model_1' }],
    ['provider name (free text is not the contract)', { provider: 'OpenAI' }],
  ])('rejects %s', (_, change) => {
    expect(ok(createAiModelInputSchema, { ...minimal, ...change })).toBe(false);
  });
});

describe('updateAiModelInputSchema', () => {
  it('accepts a partial PATCH: a provider move, a preference, clearing a price', () => {
    expect(updateAiModelInputSchema.parse({ providerId: 'p2' })).toEqual({ providerId: 'p2' });
    expect(updateAiModelInputSchema.parse({ isPreferred: true })).toEqual({ isPreferred: true });
    expect(updateAiModelInputSchema.parse({ inputPricePerMillion: null })).toEqual({ inputPricePerMillion: null });
  });

  it('does not fill create defaults', () => {
    expect(updateAiModelInputSchema.parse({ name: 'Renamed' })).toEqual({ name: 'Renamed' });
  });

  it.each([
    ['an empty body', {}],
    ['null providerId', { providerId: null }],
    ['null currency', { currency: null }],
    ['null capabilities', { capabilities: null }],
    ['7 decimal places (G-18)', { outputPricePerMillion: 1.0000001 }],
    ['unknown field', { createdAt: '2026-12-13T10:00:00.000Z' }],
  ])('rejects %s', (_, body) => {
    expect(ok(updateAiModelInputSchema, body)).toBe(false);
  });
});

describe('listAiModelsQuerySchema (contract §8.5)', () => {
  it('defaults to updatedAt desc', () => {
    expect(listAiModelsQuerySchema.parse({})).toEqual({ page: 1, pageSize: 20, sortBy: 'updatedAt', sortOrder: 'desc' });
  });

  it('parses every filter', () => {
    expect(
      listAiModelsQuerySchema.parse({ q: 'gpt', providerId: 'p1', isPreferred: 'true', sortBy: 'name', page: '2' }),
    ).toMatchObject({ q: 'gpt', providerId: 'p1', isPreferred: true, sortBy: 'name', page: 2 });
  });

  it.each([
    ['isPreferred=1 (G-11)', { isPreferred: '1' }],
    ['isPreferred=no (G-11)', { isPreferred: 'no' }],
    ['empty providerId', { providerId: '' }],
    ['sortBy price', { sortBy: 'inputPricePerMillion' }],
    ['unknown parameter', { category: 'ide' }],
  ])('rejects %s', (_, query) => {
    expect(ok(listAiModelsQuerySchema, query)).toBe(false);
  });

  it('takes the model ID from the path', () => {
    expect(aiModelIdParamsSchema.parse({ modelId: 'm1' })).toEqual({ modelId: 'm1' });
  });
});
