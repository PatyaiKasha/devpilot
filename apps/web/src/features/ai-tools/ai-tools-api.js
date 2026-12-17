// The AI Tools endpoints the web app uses (contract §8.3), checked against the
// shared schemas from @devpilot/contracts. Every call rejects with an
// ApiClientError (src/api/api-errors.js), or with the AbortError of an
// aborted `signal`. There is no delete in v1 (architecture §6.3).
import { aiToolSchema } from '@devpilot/contracts';

import { apiPath, getApiClient } from '../../api/index.js';

/** `GET /ai-tools`: `{ data: AITool[], meta }`. `query` as in contract §8.3. */
export function listAiTools(query, { signal } = {}) {
  return getApiClient().list('/ai-tools', { itemSchema: aiToolSchema, query, signal });
}

export function getAiTool(toolId, { signal } = {}) {
  return getApiClient().get(apiPath`/ai-tools/${toolId}`, { schema: aiToolSchema, signal });
}

export function createAiTool(input) {
  return getApiClient().post('/ai-tools', { schema: aiToolSchema, body: input });
}

/** `PATCH`: send only the changed fields, at least one (contract §9). */
export function updateAiTool(toolId, changes) {
  return getApiClient().patch(apiPath`/ai-tools/${toolId}`, { schema: aiToolSchema, body: changes });
}
