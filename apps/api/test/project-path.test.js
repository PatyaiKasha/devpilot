// The check of a project's local folder (contract §7.1, ADR-005) on a real
// file system.
import { chmod, mkdir, mkdtemp, realpath, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { resolveProjectPath } from '../src/common/project-path.js';

let base;
let root;
const at = (...parts) => path.join(base, ...parts);

async function makeRepository(folder) {
  await mkdir(path.join(folder, '.git'), { recursive: true });
  await writeFile(path.join(folder, '.git/HEAD'), 'ref: refs/heads/main\n');
}

beforeAll(async () => {
  base = await realpath(await mkdtemp(path.join(tmpdir(), 'devpilot-path-')));
  root = at('work');
  await makeRepository(at('work/app'));
  await mkdir(at('work/app/src'));
  await makeRepository(at('work/group/nested'));
  await makeRepository(at('outside'));
  await makeRepository(at('work-old/app'));
  await mkdir(at('work/plain'));
  await mkdir(at('work/empty-git/.git'), { recursive: true });
  await mkdir(at('work/linked'));
  await writeFile(at('work/linked/.git'), 'gitdir: ../app/.git/worktrees/linked\n');
  await mkdir(at('work/fake'));
  await writeFile(at('work/fake/.git'), 'something else\n');
  await writeFile(at('work/file'), 'x');
  await symlink(at('outside'), at('work/link-out'));
  await symlink(at('work/app'), at('work/link-in'));
  await symlink(at('work'), at('link-to-root'));
  await symlink(at('work/loop'), at('work/loop'));
  await mkdir(at('work/git-link'));
  await symlink(at('outside/.git'), at('work/git-link/.git'));
});
afterAll(() => rm(base, { recursive: true, force: true }));

describe('resolveProjectPath', () => {
  it.each([
    ['a repository in the root', 'work/app', 'work/app'],
    ['a deeper repository', 'work/group/nested', 'work/group/nested'],
    ['a linked worktree or submodule', 'work/linked', 'work/linked'],
    ['a trailing slash', 'work/app/', 'work/app'],
    ['a link that stays inside, as its target', 'work/link-in', 'work/app'],
    ['a path through a link to the root, as its target', 'link-to-root/app', 'work/app'],
  ])('accepts %s', async (_case, given, expected) => {
    expect(await resolveProjectPath(`${base}/${given}`, [root])).toBe(at(expected));
  });

  it('accepts the root itself when it is a repository, and a root given as a link', async () => {
    expect(await resolveProjectPath(at('outside'), [at('outside')])).toBe(at('outside'));
    expect(await resolveProjectPath(at('work/app'), [at('link-to-root')])).toBe(at('work/app'));
  });

  it.each([
    ['a repository outside', 'outside'],
    ['a folder whose name only starts like the root', 'work-old/app'],
    ['a link that leads outside', 'work/link-out'],
    ['".." that leads outside', 'work/../outside'],
    ['a missing folder', 'work/missing'],
    ['a file', 'work/file'],
    ['a path below a file', 'work/file/app'],
    ['a link to itself', 'work/loop'],
    ['a folder without Git', 'work/plain'],
    ['a subfolder of a repository', 'work/app/src'],
    ['an empty .git folder', 'work/empty-git'],
    ['a .git file that is not a Git link', 'work/fake'],
    ['a .git that is a symbolic link', 'work/git-link'],
    ['a name that is too long', `work/${'a'.repeat(300)}`],
  ])('refuses %s', async (_case, given) => {
    expect(await resolveProjectPath(`${base}/${given}`, [root])).toBeNull();
  });

  it('refuses everything without a usable root', async () => {
    expect(await resolveProjectPath(at('work/app'), [])).toBeNull();
    expect(await resolveProjectPath(at('work/app'), [at('missing')])).toBeNull();
  });

  it('uses the other roots when one is missing', async () => {
    expect(await resolveProjectPath(at('work/app'), [at('missing'), root])).toBe(at('work/app'));
  });

  it.skipIf(process.getuid?.() === 0)('refuses a folder it may not read', async () => {
    await makeRepository(at('work/closed'));
    await chmod(at('work/closed'), 0o000);
    try {
      expect(await resolveProjectPath(at('work/closed'), [root])).toBeNull();
    } finally {
      await chmod(at('work/closed'), 0o700);
    }
  });
});
