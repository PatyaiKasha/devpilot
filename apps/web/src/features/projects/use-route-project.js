import { useRouter } from 'next/router';

import { useApiResource } from '../../hooks/use-api-resource.js';

import { getProject } from './projects-api.js';

/**
 * The project named by the `[projectId]` route segment, loaded once the
 * router is ready (a statically optimized page has no query before that).
 * Returns `{ projectId, status, data, error, reload, setData }`.
 */
export function useRouteProject() {
  const router = useRouter();
  const { projectId } = router.query;
  const id = router.isReady && typeof projectId === 'string' && projectId !== '' ? projectId : null;
  const resource = useApiResource(id, (signal) => getProject(id, { signal }));
  return { projectId: id, ...resource };
}
