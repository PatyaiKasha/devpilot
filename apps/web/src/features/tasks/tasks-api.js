// The Tasks endpoints (contract §8.2), checked against the shared
// schemas from @devpilot/contracts. Every call rejects with an ApiClientError
// (src/api/api-errors.js), or with the AbortError of an aborted `signal`.
import { jiraImportSchema, taskSchema } from '@devpilot/contracts';

import { apiPath, getApiClient } from '../../api/index.js';

/** `GET /tasks`: `{ data: Task[], meta }`. `query` as in contract §8.2; `projectId: null` lists global tasks (G-09). */
export function listTasks(query, { signal } = {}) {
  return getApiClient().list('/tasks', { itemSchema: taskSchema, query, signal });
}

export function getTask(taskId, { signal } = {}) {
  return getApiClient().get(apiPath`/tasks/${taskId}`, { schema: taskSchema, signal });
}

/** `GET /tasks/jira-import`: values for a new task from a Jira issue (contract §7.11). `issue` is a key or a link. */
export function readJiraIssue(issue, { signal } = {}) {
  return getApiClient().get('/tasks/jira-import', { schema: jiraImportSchema, query: { issue }, signal });
}

export function createTask(input) {
  return getApiClient().post('/tasks', { schema: taskSchema, body: input });
}

/** `PATCH`: send only the changed fields, at least one (contract §9). Not `status`: see `changeTaskStatus`. */
export function updateTask(taskId, changes) {
  return getApiClient().patch(apiPath`/tasks/${taskId}`, { schema: taskSchema, body: changes });
}

export function changeTaskStatus(taskId, status) {
  return getApiClient().patch(apiPath`/tasks/${taskId}/status`, { schema: taskSchema, body: { status } });
}

export function archiveTask(taskId) {
  return getApiClient().post(apiPath`/tasks/${taskId}/archive`, { schema: taskSchema });
}

/** Permanent; resolves to `undefined` (`204 No Content`). */
export function deleteTask(taskId) {
  return getApiClient().delete(apiPath`/tasks/${taskId}`);
}
