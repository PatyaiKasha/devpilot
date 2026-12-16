// `GET /overview` (contract §8.8), checked against the shared schema from
// @devpilot/contracts. Rejects with an ApiClientError (src/api/api-errors.js),
// or with the AbortError of an aborted `signal`.
import { overviewSchema } from '@devpilot/contracts';

import { getApiClient } from '../../api/index.js';

/** `{ metrics, tasksByStatus, recentProjects, recentTasks, myFocusTasks }`. `query`: the recent list limits. */
export function getOverview(query, { signal } = {}) {
  return getApiClient().get('/overview', { schema: overviewSchema, query, signal });
}
