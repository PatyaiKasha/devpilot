import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { repoRoot } from './run-hook.js';

const dirs = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function repo(branch) {
  const dir = mkdtempSync(path.join(tmpdir(), 'session-context-'));
  dirs.push(dir);
  if (branch) {
    execFileSync('git', ['init', '-q'], { cwd: dir });
    execFileSync('git', ['symbolic-ref', 'HEAD', `refs/heads/${branch}`], { cwd: dir });
    writeFileSync(path.join(dir, 'a.txt'), 'x');
  }
  return dir;
}

// No remote in the throwaway repositories, so gh lookups fail and are skipped.
function context(dir) {
  const result = spawnSync('node', [path.join(repoRoot, '.claude/hooks/session-context.js')], {
    encoding: 'utf8',
    env: { ...process.env, CLAUDE_PROJECT_DIR: dir },
  });
  return { code: result.status, out: result.stdout };
}

describe('session-context', () => {
  it('reports the branch and uncommitted files on an issue branch', () => {
    const { code, out } = context(repo('feat/12-x'));
    expect(code).toBe(0);
    expect(out).toMatch(/Branch: feat\/12-x; 1 uncommitted file\(s\)/);
    expect(out).not.toMatch(/No PR/);
  });

  it('suggests /start-issue on main', () => {
    expect(context(repo('main')).out).toMatch(/On main: .*\/start-issue/);
  });

  it('prints nothing and succeeds outside a git repository', () => {
    expect(context(repo(null))).toEqual({ code: 0, out: '' });
  });
});
