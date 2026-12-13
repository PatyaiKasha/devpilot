import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { runHook } from './run-hook.js';

const MERGED = 'packages/database/prisma/migrations/20261201000000_init/migration.sql';
const BRANCH_ONLY = 'packages/database/prisma/migrations/20261214000000_projects/migration.sql';

// A throwaway repository: one migration merged to main, one only on a branch.
let root;

beforeAll(() => {
  root = mkdtempSync(path.join(tmpdir(), 'protect-files-'));
  const git = (...args) => execFileSync('git', args, { cwd: root, stdio: 'ignore' });
  const add = (rel) => {
    mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
    writeFileSync(path.join(root, rel), '-- sql\n');
    git('add', rel);
  };
  git('init', '-q', '-b', 'main');
  git('config', 'user.email', '1+test@users.noreply.github.com');
  git('config', 'user.name', 'test');
  add(MERGED);
  git('commit', '-q', '-m', 'init');
  git('switch', '-q', '-c', 'feat/1-projects');
  add(BRANCH_ONLY);
  git('commit', '-q', '-m', 'projects');
});

afterAll(() => rmSync(root, { recursive: true, force: true }));

const edit = (file) => runHook('protect-files.js', { tool_input: { file_path: file } }, { CLAUDE_PROJECT_DIR: root });

describe('protect-files', () => {
  it('blocks a migration merged to main', () => {
    const { code, stderr } = edit(path.join(root, MERGED));
    expect(code).toBe(2);
    expect(stderr).toMatch(/immutable/);
  });

  it('allows a migration that exists only on the issue branch', () => {
    expect(edit(path.join(root, BRANCH_ONLY)).code).toBe(0);
  });

  it('allows a new migration', () => {
    expect(edit(path.join(root, 'packages/database/prisma/migrations/20261215000000_tasks/migration.sql')).code).toBe(0);
  });

  it.each(['pnpm-lock.yaml', 'packages/database/generated/client/index.js'])('blocks %s', (rel) => {
    expect(edit(path.join(root, rel)).code).toBe(2);
  });

  it.each(['packages/database/prisma/schema.prisma', 'README.md', 'packages/database/prisma/migrations/migration_lock.toml'])(
    'allows %s',
    (rel) => {
      expect(edit(path.join(root, rel)).code).toBe(0);
    },
  );

  it('accepts a path relative to the project and ignores files outside it', () => {
    expect(edit('pnpm-lock.yaml').code).toBe(2);
    expect(edit(path.join(tmpdir(), 'pnpm-lock.yaml')).code).toBe(0);
  });

  it('tolerates empty input', () => {
    expect(runHook('protect-files.js', {}).code).toBe(0);
  });
});
