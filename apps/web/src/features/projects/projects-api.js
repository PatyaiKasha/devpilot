// The Projects endpoints (contract §8.1), checked against the shared
// schemas from @devpilot/contracts. Every call rejects with an ApiClientError
// (src/api/api-errors.js), or with the AbortError of an aborted `signal`.
import { projectFolderListingSchema, projectGitHubSchema, projectSchema } from '@devpilot/contracts';

import { apiPath, getApiClient } from '../../api/index.js';

/** `GET /projects`: `{ data: Project[], meta }`. `query` as in contract §8.1. */
export function listProjects(query, { signal } = {}) {
  return getApiClient().list('/projects', { itemSchema: projectSchema, query, signal });
}

export function getProject(projectId, { signal } = {}) {
  return getApiClient().get(apiPath`/projects/${projectId}`, { schema: projectSchema, signal });
}

/** `GET /projects/:projectId/github`: the API reads it from GitHub (contract §7.10). */
export function getProjectGitHub(projectId, { signal } = {}) {
  return getApiClient().get(apiPath`/projects/${projectId}/github`, { schema: projectGitHubSchema, signal });
}

export function createProject(input) {
  return getApiClient().post('/projects', { schema: projectSchema, body: input });
}

/** `PATCH`: send only the changed fields, at least one (contract §9). */
export function updateProject(projectId, changes) {
  return getApiClient().patch(apiPath`/projects/${projectId}`, { schema: projectSchema, body: changes });
}

export function archiveProject(projectId) {
  return getApiClient().post(apiPath`/projects/${projectId}/archive`, { schema: projectSchema });
}

export function restoreProject(projectId) {
  return getApiClient().post(apiPath`/projects/${projectId}/restore`, { schema: projectSchema });
}

/** `GET /project-folders`: the subfolders of `path`; null for the allowed folders themselves (contract §7.9). */
export function listProjectFolders(path, { signal } = {}) {
  return getApiClient().get('/project-folders', {
    schema: projectFolderListingSchema,
    query: { path: path ?? undefined },
    signal,
  });
}
