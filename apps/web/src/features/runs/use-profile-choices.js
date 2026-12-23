import { listAll } from '../../api/index.js';
import { useApiResource } from '../../hooks/use-api-resource.js';
import { listAgentProfiles } from '../agent-profiles/agent-profiles-api.js';

/** Every agent profile by name, enabled or not: `{ status, error, reload, profiles }`. */
export function useProfileChoices() {
  const { status, data, error, reload } = useApiResource('run-profile-choices', (signal) =>
    listAll(listAgentProfiles, { sortBy: 'name', sortOrder: 'asc' }, { signal }),
  );
  return { status, error, reload, profiles: data ?? [] };
}
