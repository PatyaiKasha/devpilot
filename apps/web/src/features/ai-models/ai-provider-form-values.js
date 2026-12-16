// AI Provider form values (strings, as the inputs hold them) ↔ the
// contract's create and update payloads (contract §7.4, §9). Validation uses
// the shared input schema, so the form accepts exactly what the API accepts.
import { AI_PROVIDER_LIMITS, createAiProviderInputSchema } from '@devpilot/contracts';

import { characters, fieldErrorsFrom, GENERIC_MESSAGE } from './form-errors.js';

export const AI_PROVIDER_FIELDS = Object.freeze(['name', 'websiteUrl', 'notes']);

const MESSAGES = {
  name: { too_small: 'Enter a provider name.', too_big: characters(AI_PROVIDER_LIMITS.NAME_MAX) },
  websiteUrl: { default: 'Enter a full web address starting with http:// or https://, or leave it empty.' },
  notes: { too_big: characters(AI_PROVIDER_LIMITS.NOTES_MAX) },
};

export function emptyAiProviderFormValues() {
  return { name: '', websiteUrl: '', notes: '' };
}

/** Form values for an existing provider: nulls become empty inputs. */
export function aiProviderToFormValues(provider) {
  return { name: provider.name, websiteUrl: provider.websiteUrl ?? '', notes: provider.notes ?? '' };
}

export function aiProviderFieldErrors(issues) {
  return fieldErrorsFrom(issues, AI_PROVIDER_FIELDS, MESSAGES);
}

/** `{ input }` (trimmed, empty text as null) or `{ errors }`, with the contract's create schema. */
export function validateAiProviderForm(values) {
  const parsed = createAiProviderInputSchema.safeParse(values);
  if (parsed.success) return { input: parsed.data };
  const errors = aiProviderFieldErrors(parsed.error.issues);
  return { errors: Object.keys(errors).length > 0 ? errors : { name: GENERIC_MESSAGE } };
}

/** The PATCH payload: only the fields of `input` that differ from `provider` (contract §9). */
export function changedProviderFields(provider, input) {
  return Object.fromEntries(
    AI_PROVIDER_FIELDS.filter((field) => provider[field] !== input[field]).map((field) => [field, input[field]]),
  );
}
