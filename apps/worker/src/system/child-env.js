import { realpathSync } from 'node:fs';
import path from 'node:path';

import { isInside } from '@devpilot/api/shared';

/** Everything Git and the CLI get from the worker's environment. No vendor keys, no DevPilot settings. */
const ALLOWED = [
  'HOME', 'USER', 'LOGNAME', 'LANG', 'LC_ALL', 'LC_CTYPE', 'TZ', 'TMPDIR',
  'XDG_CONFIG_HOME', 'XDG_DATA_HOME', 'XDG_STATE_HOME', 'XDG_CACHE_HOME',
];

function realOrSame(folder) {
  try {
    return realpathSync(folder);
  } catch {
    return folder;
  }
}

/** Whether the agent of some run could have written `file`, also through a symbolic link. */
export function isInProjectRoots(file, projectRoots) {
  const targets = [path.resolve(file), realOrSame(file)];
  return projectRoots.some((root) => [path.resolve(root), realOrSame(root)].some((folder) => targets.some((target) => isInside(folder, target))));
}

/** An empty `PATH` would mean the current folder, which is the project. */
const NO_PATH = '/dev/null';

/**
 * The environment of child processes, by allowlist (ADR-004). `PATH` keeps
 * only absolute folders outside the project roots: an agent can write files
 * there, and one named `git` must not be started by the next run.
 */
export function childEnv(source, projectRoots) {
  const isSafe = (folder) => path.isAbsolute(folder) && !isInProjectRoots(folder, projectRoots);
  return {
    ...Object.fromEntries(ALLOWED.flatMap((key) => (source[key] ? [[key, source[key]]] : []))),
    PATH: (source.PATH ?? '').split(path.delimiter).filter(isSafe).join(path.delimiter) || NO_PATH,
  };
}
