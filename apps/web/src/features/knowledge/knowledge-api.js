// The five Knowledge endpoints (contract §8.7), checked against the shared
// schemas from @devpilot/contracts. Every call rejects with an ApiClientError
// (src/api/api-errors.js), or with the AbortError of an aborted `signal`.
import { knowledgeDocumentSchema } from '@devpilot/contracts';

import { apiPath, getApiClient } from '../../api/index.js';

/**
 * `GET /knowledge`: `{ data: Knowledge[], meta }`. `query` as in contract §8.7;
 * `projectId: null` lists global documents, an omitted one every document.
 */
export function listKnowledgeDocuments(query, { signal } = {}) {
  return getApiClient().list('/knowledge', { itemSchema: knowledgeDocumentSchema, query, signal });
}

export function getKnowledgeDocument(documentId, { signal } = {}) {
  return getApiClient().get(apiPath`/knowledge/${documentId}`, { schema: knowledgeDocumentSchema, signal });
}

export function createKnowledgeDocument(input) {
  return getApiClient().post('/knowledge', { schema: knowledgeDocumentSchema, body: input });
}

/** `PATCH`: send only the changed fields, at least one (contract §9). */
export function updateKnowledgeDocument(documentId, changes) {
  return getApiClient().patch(apiPath`/knowledge/${documentId}`, { schema: knowledgeDocumentSchema, body: changes });
}

export function archiveKnowledgeDocument(documentId) {
  return getApiClient().post(apiPath`/knowledge/${documentId}/archive`, { schema: knowledgeDocumentSchema });
}
