// The five Agent Profiles endpoints (contract §8.6), checked against the
// shared schemas from @devpilot/contracts. Every call rejects with an
// ApiClientError (src/api/api-errors.js), or with the AbortError of an
// aborted `signal`. A profile is a saved configuration: nothing here starts,
// runs or stops an agent. There is no archive or delete in v1.
import { agentProfileSchema } from '@devpilot/contracts';

import { apiPath, getApiClient } from '../../api/index.js';

/** `GET /agent-profiles`: `{ data: AgentProfile[], meta }`. `query` as in contract §8.6. */
export function listAgentProfiles(query, { signal } = {}) {
  return getApiClient().list('/agent-profiles', { itemSchema: agentProfileSchema, query, signal });
}

export function getAgentProfile(profileId, { signal } = {}) {
  return getApiClient().get(apiPath`/agent-profiles/${profileId}`, { schema: agentProfileSchema, signal });
}

export function createAgentProfile(input) {
  return getApiClient().post('/agent-profiles', { schema: agentProfileSchema, body: input });
}

/** `PATCH`: send only the changed fields, at least one (contract §9). Arrays replace the stored ones. */
export function updateAgentProfile(profileId, changes) {
  return getApiClient().patch(apiPath`/agent-profiles/${profileId}`, { schema: agentProfileSchema, body: changes });
}

/** A new profile with the same configuration; without `name` the server picks a free copy name. */
export function duplicateAgentProfile(profileId, input = {}) {
  return getApiClient().post(apiPath`/agent-profiles/${profileId}/duplicate`, {
    schema: agentProfileSchema,
    body: input,
  });
}
