// The sample AI tools, providers and models (issue #33): valid against the
// contract, every tool category, no invented prices and no preferred model.
// The seed run against the database is in seed-database.test.js.
import {
  AI_TOOL_CATEGORIES,
  aiModelSchema,
  aiProviderSchema,
  aiToolSchema,
  createAiModelInputSchema,
  createAiProviderInputSchema,
  createAiToolInputSchema,
} from '@devpilot/contracts';
import { describe, expect, it } from 'vitest';
import {
  SAMPLE_AI_MODEL_IDS,
  SAMPLE_AI_MODELS,
  SAMPLE_AI_PROVIDER_IDS,
  SAMPLE_AI_PROVIDERS,
  SAMPLE_AI_TOOL_IDS,
  SAMPLE_AI_TOOLS,
  SAMPLE_PROJECT_IDS,
  SAMPLE_TASK_IDS,
  seeds,
} from '../src/index.js';

const NOW = '2026-12-16T00:00:00.000Z';
const withoutId = ({ id: _id, ...rest }) => rest;
const toDto = (record) => ({ ...record, createdAt: NOW, updatedAt: NOW });

const catalogs = [
  ['tools', SAMPLE_AI_TOOLS, SAMPLE_AI_TOOL_IDS, createAiToolInputSchema, aiToolSchema],
  ['providers', SAMPLE_AI_PROVIDERS, SAMPLE_AI_PROVIDER_IDS, createAiProviderInputSchema, aiProviderSchema],
  ['models', SAMPLE_AI_MODELS, SAMPLE_AI_MODEL_IDS, createAiModelInputSchema, aiModelSchema],
];

describe.each(catalogs)('sample AI %s', (_name, records, ids, createSchema, dtoSchema) => {
  it('have unique fixed IDs', () => {
    expect(new Set(records.map((r) => r.id))).toEqual(new Set(Object.values(ids)));
    expect(records).toHaveLength(Object.keys(ids).length);
  });

  it.each(records.map((r) => [r.name, r]))('%s is already a normalized create payload', (_title, record) => {
    const input = withoutId(record);
    expect(createSchema.parse(input)).toEqual(input);
  });

  it.each(records.map((r) => [r.name, r]))('%s maps to a valid DTO', (_title, record) => {
    expect(dtoSchema.parse(toDto(record))).toEqual(toDto(record));
  });
});

describe('sample AI catalogs', () => {
  it('cover every tool category, with one tool disabled', () => {
    expect(new Set(SAMPLE_AI_TOOLS.map((t) => t.category))).toEqual(new Set(AI_TOOL_CATEGORIES));
    expect(SAMPLE_AI_TOOLS.filter((t) => !t.isEnabled)).toHaveLength(1);
  });

  it('have a few providers and models, and a provider without models', () => {
    expect(SAMPLE_AI_PROVIDERS.length).toBeGreaterThanOrEqual(2);
    expect(SAMPLE_AI_MODELS.length).toBeGreaterThanOrEqual(2);
    const providerIds = new Set(Object.values(SAMPLE_AI_PROVIDER_IDS));
    for (const model of SAMPLE_AI_MODELS) expect(providerIds.has(model.providerId)).toBe(true);
    const withModels = new Set(SAMPLE_AI_MODELS.map((m) => m.providerId));
    expect(SAMPLE_AI_PROVIDERS.some((p) => !withModels.has(p.id))).toBe(true);
  });

  it('never invent pricing or limits: prices and context window are unknown (null)', () => {
    for (const model of SAMPLE_AI_MODELS) {
      expect(model).toMatchObject({ inputPricePerMillion: null, outputPricePerMillion: null, contextWindow: null });
    }
  });

  it('mark no model as preferred, so a re-seed never collides with the user’s choice', () => {
    expect(SAMPLE_AI_MODELS.filter((m) => m.isPreferred)).toEqual([]);
  });

  it('mark every record as a sample', () => {
    for (const tool of SAMPLE_AI_TOOLS) expect(tool.description).toMatch(/^Sample tool\./);
    for (const provider of SAMPLE_AI_PROVIDERS) expect(provider.notes).toMatch(/^Sample provider\./);
    for (const model of SAMPLE_AI_MODELS) expect(model.description).toMatch(/^Sample model\./);
  });

  it('use IDs that no other sample shares', () => {
    const all = [SAMPLE_PROJECT_IDS, SAMPLE_TASK_IDS, SAMPLE_AI_TOOL_IDS, SAMPLE_AI_PROVIDER_IDS, SAMPLE_AI_MODEL_IDS]
      .flatMap((ids) => Object.values(ids));
    expect(new Set(all).size).toBe(all.length);
  });

  it('seed models after their providers', () => {
    const names = seeds.map((seed) => seed.name);
    expect(names).toEqual(expect.arrayContaining(['ai-tools', 'ai-providers', 'ai-models']));
    expect(names.indexOf('ai-models')).toBeGreaterThan(names.indexOf('ai-providers'));
  });
});
