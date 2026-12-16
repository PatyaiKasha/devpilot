// AI Model form values (strings as the inputs hold them, a boolean for the
// Preferred checkbox) ↔ the contract's create and update payloads (contract
// §7.5, §9, G-04, G-15, G-18). Validation uses the shared input schema, so
// the form accepts exactly what the API accepts. An empty number field is
// null: unknown, never 0.
import { AI_MODEL_LIMITS, createAiModelInputSchema, DEFAULT_CURRENCY, STRING_ARRAY_LIMITS } from '@devpilot/contracts';

import { characters, fieldErrorsFrom, GENERIC_MESSAGE } from './form-errors.js';

export const AI_MODEL_FIELDS = Object.freeze([
  'providerId',
  'name',
  'modelKey',
  'description',
  'capabilities',
  'contextWindow',
  'inputPricePerMillion',
  'outputPricePerMillion',
  'currency',
  'notes',
  'isPreferred',
]);

const PRICE_MESSAGE = `Enter a price of 0 or more with at most ${AI_MODEL_LIMITS.PRICE_DECIMAL_PLACES} decimal places, or leave it empty if unknown.`;

const MESSAGES = {
  providerId: { default: 'Choose a provider.' },
  name: { too_small: 'Enter a model name.', too_big: characters(AI_MODEL_LIMITS.NAME_MAX) },
  modelKey: { too_big: characters(AI_MODEL_LIMITS.MODEL_KEY_MAX) },
  description: { too_big: characters(AI_MODEL_LIMITS.DESCRIPTION_MAX) },
  capabilities: {
    default: `List up to ${STRING_ARRAY_LIMITS.MAX_ITEMS} different capabilities of at most ${STRING_ARRAY_LIMITS.MAX_ITEM_LENGTH} characters each.`,
  },
  contextWindow: {
    default: `Enter a whole number of tokens from 1 to ${AI_MODEL_LIMITS.CONTEXT_WINDOW_MAX.toLocaleString('en-US')}, or leave it empty if unknown.`,
  },
  inputPricePerMillion: { default: PRICE_MESSAGE },
  outputPricePerMillion: { default: PRICE_MESSAGE },
  currency: { default: 'Enter a three-letter currency code, for example USD or EUR.' },
  notes: { too_big: characters(AI_MODEL_LIMITS.NOTES_MAX) },
  isPreferred: { default: 'Choose whether this is your preferred model.' },
};

/** Empty create form; `providerId` preselects a provider. Currency and Preferred take the contract defaults. */
export function emptyAiModelFormValues({ providerId = '' } = {}) {
  return {
    providerId,
    name: '',
    modelKey: '',
    description: '',
    capabilities: '',
    contextWindow: '',
    inputPricePerMillion: '',
    outputPricePerMillion: '',
    currency: DEFAULT_CURRENCY,
    notes: '',
    isPreferred: createAiModelInputSchema.shape.isPreferred.parse(undefined),
  };
}

const numberText = (value) => (value === null ? '' : String(value));

/** Form values for an existing model: nulls become empty inputs. */
export function aiModelToFormValues(model) {
  return {
    providerId: model.providerId,
    name: model.name,
    modelKey: model.modelKey ?? '',
    description: model.description ?? '',
    capabilities: model.capabilities.join(', '),
    contextWindow: numberText(model.contextWindow),
    inputPricePerMillion: numberText(model.inputPricePerMillion),
    outputPricePerMillion: numberText(model.outputPricePerMillion),
    currency: model.currency,
    notes: model.notes ?? '',
    isPreferred: model.isPreferred,
  };
}

/** Comma-separated text → items; blank items are dropped, the schema trims the rest. */
export function splitList(text) {
  return text
    .split(',')
    .map((item) => item.trim())
    .filter((item) => item !== '');
}

/** Empty → null (unknown); anything else → a number, NaN when it is not one (the schema rejects it). */
function toNumber(text) {
  const trimmed = text.trim();
  return trimmed === '' ? null : Number(trimmed);
}

function toRawInput(values) {
  return {
    providerId: values.providerId === '' ? undefined : values.providerId,
    name: values.name,
    modelKey: values.modelKey,
    description: values.description,
    capabilities: splitList(values.capabilities),
    contextWindow: toNumber(values.contextWindow),
    inputPricePerMillion: toNumber(values.inputPricePerMillion),
    outputPricePerMillion: toNumber(values.outputPricePerMillion),
    currency: values.currency.trim().toUpperCase(),
    notes: values.notes,
    isPreferred: values.isPreferred,
  };
}

export function aiModelFieldErrors(issues) {
  return fieldErrorsFrom(issues, AI_MODEL_FIELDS, MESSAGES);
}

/** `{ input }` (normalized: trimmed, empty text and numbers as null) or `{ errors }`, with the contract's create schema. */
export function validateAiModelForm(values) {
  const parsed = createAiModelInputSchema.safeParse(toRawInput(values));
  if (parsed.success) return { input: parsed.data };
  const errors = aiModelFieldErrors(parsed.error.issues);
  return { errors: Object.keys(errors).length > 0 ? errors : { name: GENERIC_MESSAGE } };
}

function sameValue(a, b) {
  return Array.isArray(a) ? a.length === b.length && a.every((item, index) => item === b[index]) : a === b;
}

/** The PATCH payload: only the fields of `input` that differ from `model` (contract §9). */
export function changedModelFields(model, input) {
  return Object.fromEntries(
    AI_MODEL_FIELDS.filter((field) => !sameValue(model[field], input[field])).map((field) => [field, input[field]]),
  );
}
