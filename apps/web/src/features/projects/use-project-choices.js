import { listAll } from '../../api/index.js';
import { useApiResource } from '../../hooks/use-api-resource.js';

import { listProjects } from './projects-api.js';

/**
 * Every project, active and archived, by name: the list screens (Tasks,
 * Knowledge) name each item's project and offer projects in the filter and
 * the form.
 *
 * Returns `{ status, projects, byId, activeProjects, error, reload }`;
 * `projects` is empty until loaded. `enabled = false` waits.
 */
export function useProjectChoices({ enabled = true } = {}) {
  const resource = useApiResource(enabled ? 'project-choices' : null, (signal) =>
    listAll(listProjects, { status: 'all', sortBy: 'name', sortOrder: 'asc' }, { signal }),
  );
  const projects = resource.status === 'success' ? resource.data : [];
  return {
    status: resource.status,
    error: resource.error,
    reload: resource.reload,
    projects,
    byId: new Map(projects.map((project) => [project.id, project])),
    activeProjects: projects.filter((project) => project.status === 'active'),
  };
}
