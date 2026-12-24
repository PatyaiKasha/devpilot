import { lstat, open, readdir, realpath, stat } from 'node:fs/promises';
import path from 'node:path';

import { EXECUTION_LIMITS, PROJECT_FOLDERS_MAX } from '@devpilot/contracts';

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

/** The real paths of the allowed folders that exist. */
async function resolveRoots(roots) {
  const real = await Promise.all(roots.map((root) => orNull(realpath(root))));
  return [...new Set(real.filter((root) => root !== null))];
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
  const realRoots = await resolveRoots(roots);
  if (realRoots.length === 0) return null;

  const folder = await orNull(realpath(localPath));
  if (folder === null || folder.length > EXECUTION_LIMITS.PATH_MAX) return null;
  if (!realRoots.some((root) => isInside(root, folder))) return null;
  if (!(await orNull(stat(folder)))?.isDirectory()) return null;
  return (await isGitWorkingTree(folder)) ? folder : null;
}

const byName = new Intl.Collator('en', { numeric: true });
const isHidden = (name) => name.startsWith('.');

/** Inside `root`, and no folder on the way down from it is hidden. */
function isVisibleInside(root, target) {
  return isInside(root, target) && !path.relative(root, target).split(path.sep).some(isHidden);
}

async function describeFolders(folders) {
  const listed = folders
    .filter((folder) => folder.path.length <= EXECUTION_LIMITS.PATH_MAX)
    .toSorted((a, b) => byName.compare(a.name, b.name));
  return {
    folders: await Promise.all(
      listed
        .slice(0, PROJECT_FOLDERS_MAX)
        .map(async (folder) => ({ ...folder, isGitWorkingTree: await isGitWorkingTree(folder.path) })),
    ),
    truncated: listed.length > PROJECT_FOLDERS_MAX,
  };
}

/**
 * The subfolders of a folder that projects may be in (contract §7.9), or null
 * when it cannot be listed: missing, not a folder, not readable, hidden, or
 * outside every allowed root. Without a folder: the roots themselves.
 *
 * Only names of folders leave this function. Files, hidden folders and
 * symbolic links are left out: a link can lead outside the roots.
 *
 * @param {string | undefined} folderPath An absolute path.
 * @param {readonly string[]} roots Allowed folders; none allows nothing.
 */
export async function listProjectFolders(folderPath, roots) {
  const realRoots = await resolveRoots(roots);
  if (folderPath === undefined) {
    // Roots can have the same last name, so each one is named by its full path.
    const folders = await describeFolders(realRoots.map((root) => ({ name: root, path: root })));
    return { path: null, parentPath: null, isGitWorkingTree: false, ...folders };
  }

  const folder = await orNull(realpath(folderPath));
  if (folder === null || folder.length > EXECUTION_LIMITS.PATH_MAX) return null;
  if (!realRoots.some((root) => isVisibleInside(root, folder))) return null;
  const entries = await orNull(readdir(folder, { withFileTypes: true }));
  if (entries === null) return null;

  const parent = path.dirname(folder);
  const subfolders = entries
    .filter((entry) => entry.isDirectory() && !isHidden(entry.name))
    .map(({ name }) => ({ name, path: path.join(folder, name) }));
  return {
    path: folder,
    parentPath: realRoots.some((root) => isVisibleInside(root, parent)) ? parent : null,
    isGitWorkingTree: await isGitWorkingTree(folder),
    ...(await describeFolders(subfolders)),
  };
}
