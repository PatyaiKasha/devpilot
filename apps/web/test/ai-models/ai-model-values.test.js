import { describe, expect, it } from 'vitest';

import {
  formatContextWindow,
  formatPrice,
  groupModelsByProvider,
  UNKNOWN,
} from '../../src/features/ai-models/ai-model-display.js';
import {
  aiModelFieldErrors,
  aiModelToFormValues,
  changedModelFields,
  emptyAiModelFormValues,
  validateAiModelForm,
} from '../../src/features/ai-models/ai-model-form-values.js';
import {
  clearFilters,
  DEFAULT_LIST_PARAMS,
  hasFilters,
  parseListParams,
  toRouterQuery,
} from '../../src/features/ai-models/ai-model-list-query.js';
import {
  aiProviderToFormValues,
  changedProviderFields,
  validateAiProviderForm,
} from '../../src/features/ai-models/ai-provider-form-values.js';

const PROVIDER = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';

const MODEL = {
  id: '33333333-3333-4333-8333-333333333333',
  providerId: PROVIDER,
  name: 'Example',
  modelKey: 'example-1',
  description: null,
  capabilities: ['coding'],
  contextWindow: 128000,
  inputPricePerMillion: null,
  outputPricePerMillion: 10,
  currency: 'USD',
  notes: null,
  isPreferred: false,
  createdAt: '2026-12-13T10:00:00.000Z',
  updatedAt: '2026-12-13T10:00:00.000Z',
};

describe('AI model display', () => {
  it('shows a missing price or context window as unknown, never 0', () => {
    expect(formatPrice(null, 'USD')).toBe(UNKNOWN);
    expect(formatContextWindow(null)).toBe(UNKNOWN);
    expect(formatPrice(0, 'USD')).toBe('$0.00');
  });

  it('formats prices in their currency, with up to 6 decimal places', () => {
    expect(formatPrice(2.5, 'USD')).toBe('$2.50');
    expect(formatPrice(0.075, 'EUR')).toBe('€0.075');
    expect(formatPrice(1.123456, 'USD')).toBe('$1.123456');
    expect(formatContextWindow(128000)).toBe('128,000 tokens');
  });

  it('falls back to the code for a currency Intl does not know', () => {
    expect(formatPrice(3, 'ZZZ')).toMatch(/3\.00\s?ZZZ|ZZZ\s?3\.00/);
  });

  it('groups models by provider name, keeping the list order inside a group', () => {
    const providers = new Map([
      [PROVIDER, { id: PROVIDER, name: 'Zeta' }],
      [OTHER, { id: OTHER, name: 'Alpha' }],
    ]);
    const models = [
      { id: 'a', providerId: PROVIDER },
      { id: 'b', providerId: 'missing' },
      { id: 'c', providerId: OTHER },
      { id: 'd', providerId: PROVIDER },
    ];
    const groups = groupModelsByProvider(models, providers);
    expect(groups.map((group) => group.provider?.name ?? null)).toEqual(['Alpha', 'Zeta', null]);
    expect(groups[1].models.map((model) => model.id)).toEqual(['a', 'd']);
  });
});

describe('AI model form values', () => {
  it('starts empty with the contract defaults: USD, not preferred', () => {
    expect(emptyAiModelFormValues()).toMatchObject({ providerId: '', currency: 'USD', isPreferred: false, inputPricePerMillion: '' });
    expect(emptyAiModelFormValues({ providerId: PROVIDER }).providerId).toBe(PROVIDER);
  });

  it('asks for a provider and a name', () => {
    expect(validateAiModelForm(emptyAiModelFormValues()).errors).toEqual({
      providerId: 'Choose a provider.',
      name: 'Enter a model name.',
    });
  });

  it('sends empty numbers as null (unknown) and parses the rest', () => {
    const values = {
      ...emptyAiModelFormValues({ providerId: PROVIDER }),
      name: ' Example ',
      capabilities: 'coding, , reasoning',
      contextWindow: ' 200000 ',
      outputPricePerMillion: '0',
      currency: 'eur',
    };
    expect(validateAiModelForm(values).input).toEqual({
      providerId: PROVIDER,
      name: 'Example',
      modelKey: null,
      description: null,
      capabilities: ['coding', 'reasoning'],
      contextWindow: 200000,
      inputPricePerMillion: null,
      outputPricePerMillion: 0,
      currency: 'EUR',
      notes: null,
      isPreferred: false,
    });
  });

  it('rejects numbers the contract does not accept (G-15, G-18)', () => {
    const values = {
      ...emptyAiModelFormValues({ providerId: PROVIDER }),
      name: 'x',
      contextWindow: '1.5',
      inputPricePerMillion: '-1',
      outputPricePerMillion: '0.1234567',
      currency: 'US',
    };
    expect(Object.keys(validateAiModelForm(values).errors)).toEqual([
      'contextWindow',
      'inputPricePerMillion',
      'outputPricePerMillion',
      'currency',
    ]);
    expect(validateAiModelForm({ ...values, contextWindow: 'abc' }).errors.contextWindow).toMatch(/whole number/);
  });

  it('round-trips a model and sends only the changed fields', () => {
    const values = aiModelToFormValues(MODEL);
    expect(values).toMatchObject({ inputPricePerMillion: '', outputPricePerMillion: '10', contextWindow: '128000' });
    expect(changedModelFields(MODEL, validateAiModelForm(values).input)).toEqual({});
    const { input } = validateAiModelForm({ ...values, inputPricePerMillion: '2.5', capabilities: 'coding, vision' });
    expect(changedModelFields(MODEL, input)).toEqual({ inputPricePerMillion: 2.5, capabilities: ['coding', 'vision'] });
  });

  it('maps API validation details to fields', () => {
    expect(aiModelFieldErrors([{ field: 'capabilities.2', code: 'too_big' }, { field: 'x', code: 'custom' }])).toEqual({
      capabilities: 'List up to 20 different capabilities of at most 50 characters each.',
    });
  });
});

describe('AI provider form values', () => {
  it('validates, normalizes and diffs a provider', () => {
    expect(validateAiProviderForm({ name: ' ', websiteUrl: 'nope', notes: '' }).errors).toEqual({
      name: 'Enter a provider name.',
      websiteUrl: 'Enter a full web address starting with http:// or https://, or leave it empty.',
    });
    const provider = { id: PROVIDER, name: 'Acme', websiteUrl: null, notes: null };
    const { input } = validateAiProviderForm({ ...aiProviderToFormValues(provider), notes: ' Main ' });
    expect(input).toEqual({ name: 'Acme', websiteUrl: null, notes: 'Main' });
    expect(changedProviderFields(provider, input)).toEqual({ notes: 'Main' });
  });
});

describe('AI model list query', () => {
  it('defaults to the contract defaults with no filters', () => {
    expect(parseListParams({})).toEqual(DEFAULT_LIST_PARAMS);
    expect(toRouterQuery(DEFAULT_LIST_PARAMS)).toEqual({});
    expect(hasFilters(DEFAULT_LIST_PARAMS)).toBe(false);
  });

  it('reads filters from the URL, writes them back and clears them', () => {
    const query = { q: 'gpt', providerId: PROVIDER, isPreferred: 'true', sortBy: 'name', sortOrder: 'asc', page: '2' };
    const params = parseListParams(query);
    expect(params).toMatchObject({ providerId: PROVIDER, isPreferred: true, page: 2 });
    expect(toRouterQuery(params)).toEqual(query);
    expect(clearFilters(params)).toMatchObject({ q: undefined, providerId: undefined, isPreferred: undefined, sortBy: 'name', page: 1 });
  });

  it('ignores invalid values; provider IDs are opaque (ADR-001)', () => {
    expect(parseListParams({ providerId: ' ', isPreferred: '1', sortBy: 'price' })).toEqual(DEFAULT_LIST_PARAMS);
    expect(parseListParams({ providerId: 'any-id' }).providerId).toBe('any-id');
  });
});
