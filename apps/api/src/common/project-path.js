import { lstat, open, realpath, stat } from 'node:fs/promises';
import path from 'node:path';

import { EXECUTION_LIMITS } from '@devpilot/contracts';

/** File system answers that mean "this path cannot be used", not "the server is broken". */
const UNUSABLE = new Set(['ENOENT', 'ENOTDIR', 'EACCES', 'EPERM', 'ELOOP', 'ENAMETOOLONG']);

async function orNull(promise) {
  try {
    return await promise;
  } catch (error) {
    if (UNUSABLE.has(error.code)) return null;
    throw error;
  }
}

/** True for `root` itself and everything below it; `/work-old` is not inside `/work`. */
export function isInside(root, target) {
  const relative = path.relative(root, target);
  return relative === '' || (relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative));
}

async function startsWithGitdir(file) {
  const handle = await orNull(open(file, 'r'));
  if (!handle) return false;
  try {
    const { buffer, bytesRead } = await handle.read(Buffer.alloc(8), 0, 8, 0);
    return buffer.toString('utf8', 0, bytesRead) === 'gitdir: ';
  } finally {
    await handle.close();
  }
}

/**
 * True when `folder` is the top of a Git working tree: `.git` is a repository
 * directory, or the file Git writes for a linked worktree or a submodule.
 * Git itself is not started: its configuration in an unknown folder can name
 * commands to run.
 */
async function isGitWorkingTree(folder) {
  const dotGit = path.join(folder, '.git');
  const entry = await orNull(lstat(dotGit));
  if (entry?.isFile()) return startsWithGitdir(dotGit);
  if (!entry?.isDirectory()) return false;
  return (await orNull(lstat(path.join(dotGit, 'HEAD')))) !== null;
}

/**
 * The real path of a project folder (contract §7.1, ADR-005), or null when it
 * cannot be used: missing, not a folder, not the top of a Git working tree, or
 * outside every allowed root. Symbolic links are resolved on both sides before
 * they are compared. The Git check comes last, so nothing outside the roots is
 * opened.
 *
 * @param {string} localPath An absolute path.
 * @param {readonly string[]} roots Allowed folders; none allows nothing.
 * @returns {Promise<string | null>}
 */
export async function resolveProjectPath(localPath, roots) {
  const realRoots = (await Promise.all(roots.map((root) => orNull(realpath(root))))).filter((root) => root !== null);
  if (realRoots.length === 0) return null;

  const folder = await orNull(realpath(localPath));
  if (folder === null || folder.length > EXECUTION_LIMITS.PATH_MAX) return null;
  if (!realRoots.some((root) => isInside(root, folder))) return null;
  if (!(await orNull(stat(folder)))?.isDirectory()) return null;
  return (await isGitWorkingTree(folder)) ? folder : null;
}
