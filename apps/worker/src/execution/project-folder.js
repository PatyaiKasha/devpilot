import { resolveProjectPath } from '@devpilot/api/shared';

import { ExecutionFailure } from './failure.js';

/** The folder of an execution's snapshot, if it is still the same allowed Git folder. */
export async function requireProjectFolder(snapshot, projectRoots) {
  const folder = await resolveProjectPath(snapshot.project.localPath, projectRoots);
  if (folder !== snapshot.project.localPath) {
    throw new ExecutionFailure('project_path_unavailable', 'The project folder is missing or no longer allowed.');
  }
  return folder;
}
