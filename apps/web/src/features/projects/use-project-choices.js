import { PAGINATION } from '@devpilot/contracts';

import { useApiResource } from '../../hooks/use-api-resource.js';

import { listProjects } from './projects-api.js';

/**
 * The projects a list screen (Tasks, Knowledge) needs, to name each item's
 * project and to offer projects in the filter and the form: one page of the largest size
 * (contract §4), active and archived, by name. In a workspace with more
 * projects, an item of a project past that page shows without its name.
 *
 * Returns `{ status, projects, byId, activeProjects, error, reload }`;
 * `projects` is empty until loaded. `enabled = false` waits.
 */
export function useProjectChoices({ enabled = true } = {}) {
  const resource = useApiResource(enabled ? 'project-choices' : null, (signal) =>
    listProjects(
      { status: 'all', sortBy: 'name', sortOrder: 'asc', page: 1, pageSize: PAGINATION.MAX_PAGE_SIZE },
      { signal },
    ),
  );
  const projects = resource.status === 'success' ? resource.data.data : [];
  return {
    status: resource.status,
    error: resource.error,
    reload: resource.reload,
    projects,
    byId: new Map(projects.map((project) => [project.id, project])),
    activeProjects: projects.filter((project) => project.status === 'active'),
  };
}
