// The commit of a run's changes: a run of the fake CLI, the owner's request,
// and the real Git in a temporary project (ADR-005 addition, D-018).
import { chmodSync, existsSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { createDbClient } from '@devpilot/database';
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';

import { createCommitter } from '../src/execution/committer.js';
import { createProcessor } from '../src/execution/processor.js';
import { createExecutionQueue } from '../src/execution/queue.js';
import { createGit } from '../src/system/git.js';

import { createFixtures, createWorkspace, git, silentLogger, TEST_DATABASE_URL } from './helpers.js';

const OWNER = '30bce500-0000-4000-8000-000000000003';
const MESSAGE = 'Fix the typos\n\n# Not a comment\nSecond line';

describe.skipIf(!TEST_DATABASE_URL)('committer', () => {
  const db = TEST_DATABASE_URL ? createDbClient({ connectionString: TEST_DATABASE_URL }) : undefined;
  let workspace;
  let fixtures;
  let project;
  let env;
  let base;

  const at = (name) => path.join(project, name);
  const write = (name, text) => writeFileSync(at(name), text);
  const inProject = (...args) => git(project, ...args);
  const head = () => inProject('rev-parse', 'HEAD').trim();
  const status = () => inProject('status', '--porcelain');
  const commits = () => inProject('log', '--all', '--format=%H').trim().split('\n');
  const config = () => ({ projectRoots: [workspace.root], claudeCommand: 'unused' });

  beforeEach(async () => {
    workspace = createWorkspace();
    ({ project } = workspace);
    // Only the settings of the project count, not those of whoever runs the tests.
    env = { PATH: process.env.PATH, HOME: workspace.base };
    inProject('config', 'user.name', 'The Owner');
    inProject('config', 'user.email', 'owner@example.com');
    base = head();
    fixtures = createFixtures(db, OWNER, workspace);
    await fixtures.cleanUp();
  });
  afterEach(() => workspace.remove());
  afterAll(async () => {
    await fixtures?.cleanUp();
    await db?.$disconnect();
  });

  /** A finished run of the fake CLI. */
  async function run(scenario = 'success') {
    const { id } = await fixtures.createExecution();
    const queue = createExecutionQueue(db, { ownerId: OWNER });
    const processor = createProcessor({
      queue, config: { ...config(), claudeCommand: workspace.fakeClaude({ scenario }) }, logger: silentLogger, watchMs: 20,
    });
    await processor.run(await queue.takeNext(), new AbortController().signal);
    return fixtures.read(id);
  }

  /** The record of a finished run that changed `files`, without starting a CLI. */
  async function finished(files = { 'a.txt': 'changed\n', 'new.txt': 'new\n' }) {
    for (const [name, text] of Object.entries(files)) write(name, text);
    const { changedFiles, diff, changesTree } = await reader().changesSince(base, Object.keys(files));
    const events = Object.keys(files).map((name, index) => ({ sequence: index + 1, eventType: 'tool_used', payload: { tool: 'write', path: name, succeeded: true } }));
    return fixtures.createExecution({
      status: 'completed', startedAt: new Date(), finishedAt: new Date(), baseCommit: base, changedFiles, diff, changesTree, events: { create: events },
    });
  }

  /** What the API does when the owner asks for the commit. */
  const request = (id, data = {}) =>
    db.agentExecution.update({
      where: { id },
      data: { commitState: 'requested', commitMessage: MESSAGE, commitRequestedAt: new Date(), ...data },
    });

  /** The worker reaches the oldest request; `changeQueue` can break a step. */
  async function answer(id, changeQueue = (queue) => queue) {
    const queue = changeQueue(createExecutionQueue(db, { ownerId: OWNER }));
    await createCommitter({ queue, config: config(), logger: silentLogger, env }).run(await queue.findCommitRequest());
    return fixtures.read(id);
  }

  const reader = () => createGit({ folder: project, env });
  const writeCommit = (record) =>
    reader().writeCommit({ baseCommit: base, tree: record.changesTree, writtenPaths: [], message: MESSAGE, date: record.commitRequestedAt });

  /** The folder, the index and the history, to compare. */
  const snapshot = () => ({ head: head(), status: status(), index: inProject('ls-files', '--stage'), commits: commits(), a: readFileSync(at('a.txt'), 'utf8') });

  async function expectRefused(id, code) {
    const before = snapshot();
    const record = await answer(id);
    expect(record).toMatchObject({ commitState: 'failed', commitFailureCode: code, commitHash: null, commitFinishedAt: expect.any(Date) });
    expect(snapshot()).toEqual(before);
    return record;
  }

  it('makes one commit of what was shown, by the owner, and leaves the folder clean for the next run', async () => {
    const { id } = await run();
    await request(id);
    const record = await answer(id);

    expect(record).toMatchObject({ commitState: 'committed', commitHash: head(), commitFailureCode: null });
    expect(commits()).toEqual([head(), base]);
    expect(status()).toBe('');
    expect(inProject('log', '-1', '--format=%an <%ae>|%cn <%ce>|%P|%B').trim()).toBe(
      `The Owner <owner@example.com>|The Owner <owner@example.com>|${base}|${MESSAGE}`,
    );
    expect(inProject('show', '--name-status', '--format=', 'HEAD').trim().split('\n')).toEqual(['M\ta.txt', 'A\tnew.txt']);
    expect(inProject('symbolic-ref', '--short', 'HEAD').trim()).not.toBe('');
    expect(inProject('reflog', '-1', '--format=%gs').trim()).toBe('commit: Fix the typos');

    // The fake agent writes the same texts again, so give it something to change.
    write('a.txt', 'other\n');
    inProject('commit', '-qam', 'by hand');
    expect(await run()).toMatchObject({ status: 'completed', changesTree: expect.any(String) });
  });

  it('commits the changes of a failed run', async () => {
    const { id } = await run('crash');
    await request(id);
    expect(await answer(id)).toMatchObject({ status: 'failed', commitState: 'committed' });
    expect(status()).toBe('');
  });

  it('works on a detached HEAD and does not mind that the owner staged the same changes', async () => {
    inProject('checkout', '-q', '--detach');
    const { id } = await finished();
    inProject('add', 'a.txt');
    await request(id);
    expect((await answer(id)).commitHash).toBe(head());
    expect(status()).toBe('');
  });

  it('does not commit files that Git ignores', async () => {
    const { id, changedFiles } = await finished({ 'ignored.txt': 'IGNORED\n', '.gitignore': 'ignored.txt\nhidden.js\n', 'hidden.js': 'HIDDEN\n' });
    expect(changedFiles.filter((file) => file.ignored).map((file) => file.path)).toEqual(['hidden.js', 'ignored.txt']);
    await request(id);
    expect((await answer(id)).commitState).toBe('committed');
    expect(inProject('show', '--name-only', '--format=', 'HEAD').trim()).toBe('.gitignore');
    expect(readFileSync(at('ignored.txt'), 'utf8')).toBe('IGNORED\n');
    // Not even their content is in the repository.
    const blob = inProject('hash-object', 'ignored.txt').trim();
    expect(() => inProject('cat-file', '-e', blob)).toThrow();
  });

  it.each(['--assume-unchanged', '--skip-worktree'])('commits a file marked %s that the agent changed, and keeps the mark', async (flag) => {
    inProject('update-index', flag, 'a.txt');
    const mark = inProject('ls-files', '-v', 'a.txt');
    const { id } = await finished();
    await request(id);
    expect((await answer(id)).commitState).toBe('committed');
    expect(inProject('show', 'HEAD:a.txt')).toBe('changed\n');
    expect(inProject('ls-files', '-v', 'a.txt')).toBe(mark);
  });

  it.each([
    ['a changed file', () => write('a.txt', 'mine\n')],
    ['a new file', () => write('mine.txt', 'mine\n')],
    ['a deleted file', () => rmSync(at('new.txt'))],
    ['something else in the index', () => { write('a.txt', 'staged\n'); inProject('add', 'a.txt'); write('a.txt', 'changed\n'); }],
  ])('refuses after %s, and leaves everything as it is', async (_name, change) => {
    const { id } = await finished();
    change();
    await request(id);
    await expectRefused(id, 'changes_differ');
  });

  it('refuses after a new commit', async () => {
    const { id } = await finished();
    inProject('commit', '-q', '--allow-empty', '-m', 'mine');
    await request(id);
    await expectRefused(id, 'head_moved');
  });

  it('refuses when a file changes between the check and the commit', async () => {
    const { id } = await finished();
    await request(id);
    const real = createGit({ folder: project, env });
    expect(await real.hasSameChanges({ baseCommit: base, tree: (await fixtures.read(id)).changesTree, writtenPaths: [] })).toBe(true);
    write('a.txt', 'late\n');
    expect(await writeCommit(await fixtures.read(id))).toBeNull();
  });

  it('refuses while a merge is not finished', async () => {
    const { id } = await finished();
    write('.git/MERGE_HEAD', `${base}\n`);
    await request(id);
    await expectRefused(id, 'commit_failed');
  });

  it.each(['user.name', 'user.email'])('refuses without %s, and does not guess it', async (key) => {
    const { id } = await finished();
    inProject('config', '--unset', key);
    await request(id);
    await expectRefused(id, 'author_unknown');
  });

  it('refuses a request that waited for more than 24 hours, and one for a folder that is gone', async () => {
    const { id } = await finished();
    await request(id, { commitRequestedAt: new Date(Date.now() - 24 * 3_600_000 - 1000) });
    await expectRefused(id, 'request_expired');

    await request(id, { commitFinishedAt: null, commitFailureCode: null, commitFailureMessage: null });
    renameSync(project, `${project}-old`);
    expect(await answer(id)).toMatchObject({ commitState: 'failed', commitFailureCode: 'project_path_unavailable' });
  });

  it('can be asked again after a refusal', async () => {
    const { id } = await finished();
    write('mine.txt', 'mine\n');
    await request(id);
    await expectRefused(id, 'changes_differ');
    rmSync(at('mine.txt'));
    await request(id, { commitFinishedAt: null, commitFailureCode: null, commitFailureMessage: null });
    expect((await answer(id)).commitState).toBe('committed');
  });

  it('starts no hook, editor or signing program of the project', async () => {
    const marker = path.join(workspace.base, 'ran');
    const script = path.join(workspace.base, 'script');
    writeFileSync(script, `#!/bin/sh\necho "$0 $@" >> ${marker}\n`);
    chmodSync(script, 0o755);
    const hooks = [
      'pre-commit', 'prepare-commit-msg', 'commit-msg', 'post-commit', 'reference-transaction', 'post-index-change', 'post-rewrite', 'pre-auto-gc',
    ];
    const { id } = await finished();
    for (const hook of hooks) {
      writeFileSync(at(`.git/hooks/${hook}`), readFileSync(script));
      chmodSync(at(`.git/hooks/${hook}`), 0o755);
      inProject('config', `hook.my.${hook}.event`, hook);
      inProject('config', `hook.my.${hook}.command`, script);
    }
    for (const key of ['core.editor', 'gpg.program', 'gpg.ssh.program', 'core.fsmonitor', 'core.pager']) inProject('config', key, script);
    inProject('config', 'commit.gpgSign', 'true');
    rmSync(marker, { force: true });

    await request(id);
    expect((await answer(id)).commitState).toBe('committed');
    expect(existsSync(marker) ? readFileSync(marker, 'utf8') : '').toBe('');
    expect(inProject('cat-file', 'commit', 'HEAD')).not.toContain('gpgsig');
  });

  it('refuses a project with a filter that is not Git LFS, and does not start it', async () => {
    const marker = path.join(workspace.base, 'ran');
    const { id } = await finished();
    inProject('config', 'filter.mine.clean', `touch ${marker}; cat`);
    write('.git/info/attributes', '* filter=mine\n');
    await request(id);
    const record = await answer(id);
    expect(record).toMatchObject({ commitState: 'failed', commitFailureCode: 'filter_not_allowed' });
    expect(head()).toBe(base);
    expect(existsSync(marker)).toBe(false);
  });

  describe('after a crash', () => {
    /** The next worker finishes the request with exactly one new commit. */
    async function expectOneCommit(id) {
      const record = await answer(id);
      expect(record).toMatchObject({ commitState: 'committed', commitHash: expect.any(String) });
      expect(commits().filter((hash) => hash !== base && inProject('log', '-1', '--format=%s', hash).trim() === 'Fix the typos')).toEqual([record.commitHash]);
      return record;
    }

    it('before the hash was stored', async () => {
      const { id } = await finished();
      await writeCommit(await request(id));
      expect(head()).toBe(base);
      await expectOneCommit(id);
      expect(status()).toBe('');
    });

    it('before the branch moved', async () => {
      const { id } = await finished();
      await request(id, { commitHash: await writeCommit({ ...(await fixtures.read(id)), commitRequestedAt: new Date() }) });
      expect(head()).toBe(base);
      await expectOneCommit(id);
      expect(status()).toBe('');
    });

    it('after the branch moved, before the index was refreshed', async () => {
      const { id } = await finished();
      const commitHash = await writeCommit({ ...(await fixtures.read(id)), commitRequestedAt: new Date() });
      // Also a day later: the commit exists, so the request has not expired.
      await request(id, { commitHash, commitRequestedAt: new Date(Date.now() - 48 * 3_600_000) });
      inProject('update-ref', 'HEAD', commitHash);
      expect(status()).not.toBe('');
      expect((await expectOneCommit(id)).commitHash).toBe(commitHash);
      expect(status()).toBe('');
    });

    it('before the result was stored, also when the owner went on in the project', async () => {
      const { id } = await finished();
      await request(id);
      const broken = (queue) => ({ ...queue, finishCommit: () => Promise.reject(new Error('no database')) });
      await expect(answer(id, broken)).rejects.toThrow('no database');
      const made = head();
      expect(await fixtures.read(id)).toMatchObject({ commitState: 'requested', commitHash: made });
      inProject('commit', '-q', '--allow-empty', '-m', 'mine');
      inProject('checkout', '-q', '--detach', base);

      expect((await expectOneCommit(id)).commitHash).toBe(made);
      expect(head()).toBe(base);
    });
  });
});
