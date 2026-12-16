// Sample AI providers and models (issue #33): catalog entries for local
// development and demos, marked as samples. A provider is not a connection or
// a credential record.
//
// Prices and context windows are left null (unknown): they are user-maintained
// metadata, and the seed must not invent current pricing (architecture §6.4).
// No model is preferred, so the seed can never collide with a model the user
// already marked preferred (one per owner, partial unique index).
//
// Repeatable: a record is created once, by its fixed ID, and never updated on
// later runs, so edits made in the app survive a re-seed. Providers are seeded
// before the models that reference them.

/** Fixed IDs, so the seed is an upsert and tests can find the records. */
export const SAMPLE_AI_PROVIDER_IDS = Object.freeze({
  anthropic: '5a1ea1b0-0000-4000-8000-000000000001',
  openai: '5a1ea1b0-0000-4000-8000-000000000002',
  google: '5a1ea1b0-0000-4000-8000-000000000003',
});

export const SAMPLE_AI_MODEL_IDS = Object.freeze({
  claudeOpus: '5a1ea1d0-0000-4000-8000-000000000001',
  claudeSonnet: '5a1ea1d0-0000-4000-8000-000000000002',
  claudeHaiku: '5a1ea1d0-0000-4000-8000-000000000003',
});

const PROVIDER_NOTE = 'Sample provider. Catalog entry only, not a connection.';

/**
 * Editable fields; `ownerId` is added at seed time. Only Anthropic has sample
 * models: a provider with no models is a valid catalog state to show.
 */
export const SAMPLE_AI_PROVIDERS = Object.freeze([
  {
    id: SAMPLE_AI_PROVIDER_IDS.anthropic,
    name: 'Anthropic',
    websiteUrl: 'https://www.anthropic.com',
    notes: PROVIDER_NOTE,
  },
  {
    id: SAMPLE_AI_PROVIDER_IDS.openai,
    name: 'OpenAI',
    websiteUrl: 'https://openai.com',
    notes: PROVIDER_NOTE,
  },
  {
    id: SAMPLE_AI_PROVIDER_IDS.google,
    name: 'Google',
    websiteUrl: 'https://ai.google.dev',
    notes: PROVIDER_NOTE,
  },
]);

const sample = (text) => `Sample model. ${text}`;
const UNKNOWN_METADATA = 'Prices and context window are unknown until you enter them.';

/** Editable fields, as the API would store them; `ownerId` is added at seed time. */
export const SAMPLE_AI_MODELS = Object.freeze([
  {
    id: SAMPLE_AI_MODEL_IDS.claudeOpus,
    providerId: SAMPLE_AI_PROVIDER_IDS.anthropic,
    name: 'Claude Opus 5.5',
    modelKey: 'claude-opus-5-5',
    description: sample('Most capable model of the family.'),
    capabilities: ['reasoning', 'coding', 'vision'],
    contextWindow: null,
    inputPricePerMillion: null,
    outputPricePerMillion: null,
    currency: 'USD',
    notes: UNKNOWN_METADATA,
    isPreferred: false,
  },
  {
    id: SAMPLE_AI_MODEL_IDS.claudeSonnet,
    providerId: SAMPLE_AI_PROVIDER_IDS.anthropic,
    name: 'Claude Sonnet 5.5',
    modelKey: 'claude-sonnet-5-5',
    description: sample('Balanced speed and capability.'),
    capabilities: ['reasoning', 'coding'],
    contextWindow: null,
    inputPricePerMillion: null,
    outputPricePerMillion: null,
    currency: 'USD',
    notes: UNKNOWN_METADATA,
    isPreferred: false,
  },
  {
    id: SAMPLE_AI_MODEL_IDS.claudeHaiku,
    providerId: SAMPLE_AI_PROVIDER_IDS.anthropic,
    name: 'Claude Haiku 5.5',
    modelKey: 'claude-haiku-5-5',
    description: sample('Fastest model of the family.'),
    capabilities: ['coding'],
    contextWindow: null,
    inputPricePerMillion: null,
    outputPricePerMillion: null,
    currency: 'USD',
    notes: UNKNOWN_METADATA,
    isPreferred: false,
  },
]);

export const aiProvidersSeed = {
  name: 'ai-providers',
  async run(db, { ownerId }) {
    for (const provider of SAMPLE_AI_PROVIDERS) {
      await db.aiProvider.upsert({
        where: { id: provider.id },
        create: { ...provider, ownerId },
        update: {},
      });
    }
  },
};

export const aiModelsSeed = {
  name: 'ai-models',
  async run(db, { ownerId }) {
    for (const model of SAMPLE_AI_MODELS) {
      await db.aiModel.upsert({
        where: { id: model.id },
        create: { ...model, ownerId },
        update: {},
      });
    }
  },
};
