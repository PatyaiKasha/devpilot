// The AI Providers and AI Models endpoints the web app uses (contract §8.4,
// §8.5), checked against the shared schemas from @devpilot/contracts. Every
// call rejects with an ApiClientError (src/api/api-errors.js), or with the
// AbortError of an aborted `signal`. Providers and models are catalog data,
// not integrations; there is no delete in v1 (architecture §6.4).
import { aiModelSchema, aiProviderSchema } from '@devpilot/contracts';

import { apiPath, getApiClient, listAll } from '../../api/index.js';

/** `GET /ai-providers`: `{ data: AIProvider[], meta }`. */
export function listAiProviders(query, { signal } = {}) {
  return getApiClient().list('/ai-providers', { itemSchema: aiProviderSchema, query, signal });
}

/** Every provider, by name, as an array: names, the filter and the model form need them all. */
export function listAllAiProviders({ signal } = {}) {
  return listAll(listAiProviders, { sortBy: 'name', sortOrder: 'asc' }, { signal });
}

export function createAiProvider(input) {
  return getApiClient().post('/ai-providers', { schema: aiProviderSchema, body: input });
}

/** `PATCH`: send only the changed fields, at least one (contract §9). */
export function updateAiProvider(providerId, changes) {
  return getApiClient().patch(apiPath`/ai-providers/${providerId}`, { schema: aiProviderSchema, body: changes });
}

/** `GET /ai-models`: `{ data: AIModel[], meta }`. `query` as in contract §8.5. */
export function listAiModels(query, { signal } = {}) {
  return getApiClient().list('/ai-models', { itemSchema: aiModelSchema, query, signal });
}

export function getAiModel(modelId, { signal } = {}) {
  return getApiClient().get(apiPath`/ai-models/${modelId}`, { schema: aiModelSchema, signal });
}

export function createAiModel(input) {
  return getApiClient().post('/ai-models', { schema: aiModelSchema, body: input });
}

/** `PATCH`: send only the changed fields. `isPreferred: true` clears the previous preferred model (contract §7.5). */
export function updateAiModel(modelId, changes) {
  return getApiClient().patch(apiPath`/ai-models/${modelId}`, { schema: aiModelSchema, body: changes });
}
