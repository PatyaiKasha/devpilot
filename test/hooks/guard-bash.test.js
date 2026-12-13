import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { runHook } from './run-hook.js';

const NOREPLY = '12345+someone@users.noreply.github.com';

// A throwaway repository, so branch and user.email are under test control.
function makeRepo({ branch, email }) {
  const dir = mkdtempSync(path.join(tmpdir(), 'guard-bash-'));
  const git = (...args) => execFileSync('git', args, { cwd: dir, stdio: 'ignore' });
  git('init', '-q');
  git('symbolic-ref', 'HEAD', `refs/heads/${branch}`);
  if (email) git('config', 'user.email', email);
  return dir;
}

let feature;
let onMain;
let wrongEmail;
let noEmail;

beforeAll(() => {
  feature = makeRepo({ branch: 'feat/1-x', email: NOREPLY });
  onMain = makeRepo({ branch: 'main', email: NOREPLY });
  wrongEmail = makeRepo({ branch: 'feat/1-x', email: 'person@example.com' });
  noEmail = makeRepo({ branch: 'feat/1-x' });
});

afterAll(() => {
  for (const dir of [feature, onMain, wrongEmail, noEmail]) rmSync(dir, { recursive: true, force: true });
});

const guard = (command, cwd = feature, env) => runHook('guard-bash.js', { cwd, tool_input: { command } }, env);

describe('guard-bash: merging PRs', () => {
  it.each(['gh pr merge 72 --squash', 'git status && gh pr merge 72', 'gh  pr   merge'])('blocks %j', (command) => {
    const { code, stderr } = guard(command);
    expect(code).toBe(2);
    expect(stderr).toMatch(/never merges/);
  });

  it.each(['gh pr view 72', 'gh pr checks 72', 'gh pr create --body-file body.md'])('allows %j', (command) => {
    expect(guard(command).code).toBe(0);
  });
});

describe('guard-bash: pushing', () => {
  it.each([
    'git push -f origin feat/1-x',
    'git push --force',
    'git push --force-with-lease origin feat/1-x',
    'git push --force-if-includes',
    'git push origin +feat/1-x',
  ])('blocks force-push %j', (command) => {
    const { code, stderr } = guard(command);
    expect(code).toBe(2);
    expect(stderr).toMatch(/force-push/);
  });

  it.each(['git push origin main', 'git push origin HEAD:main', 'git push origin feat/1-x:refs/heads/main'])(
    'blocks pushing to main: %j',
    (command) => {
      const { code, stderr } = guard(command);
      expect(code).toBe(2);
      expect(stderr).toMatch(/pushing to main/);
    },
  );

  it('blocks a bare push while on main', () => {
    expect(guard('git push', onMain).code).toBe(2);
  });

  it.each(['git push', 'git push -u origin feat/1-x', 'git push origin feat/1-x:feat/1-x'])(
    'allows a feature-branch push %j',
    (command) => {
      expect(guard(command).code).toBe(0);
    },
  );
});

describe('guard-bash: commit author email', () => {
  it('allows a commit with the noreply user.email', () => {
    expect(guard("git commit -m 'x'").code).toBe(0);
  });

  it('blocks a commit when user.email is not a noreply address', () => {
    const { code, stderr } = guard("git commit -m 'x'", wrongEmail);
    expect(code).toBe(2);
    expect(stderr).toMatch(/person@example\.com.*not a GitHub noreply/);
  });

  it('blocks a commit when user.email is unset', () => {
    // An empty HOME/XDG keeps the machine's global git config out of the test.
    const empty = mkdtempSync(path.join(tmpdir(), 'guard-home-'));
    try {
      const { code, stderr } = guard('git commit -m x', noEmail, {
        HOME: empty,
        XDG_CONFIG_HOME: empty,
        GIT_CONFIG_NOSYSTEM: '1',
      });
      expect(code).toBe(2);
      expect(stderr).toMatch(/\(unset\)/);
    } finally {
      rmSync(empty, { recursive: true, force: true });
    }
  });

  it.each([
    'git -c user.email=a@b.c commit -m x',
    "git commit --author='A <a@example.com>' -m x",
  ])('blocks an overriding author %j', (command) => {
    expect(guard(command).code).toBe(2);
  });

  it('blocks GIT_AUTHOR_EMAIL that is not noreply', () => {
    expect(guard('git commit -m x', feature, { GIT_AUTHOR_EMAIL: 'a@example.com' }).code).toBe(2);
  });

  it('allows a noreply --author', () => {
    expect(guard(`git commit --author="A <${NOREPLY}>" -m x`, wrongEmail).code).toBe(0);
  });

  it.each(['git log --oneline', 'git show HEAD', 'pnpm test'])('ignores %j', (command) => {
    expect(guard(command, wrongEmail).code).toBe(0);
  });
});

it('guard-bash: tolerates empty input', () => {
  expect(runHook('guard-bash.js', {}).code).toBe(0);
});

describe('guard-bash: text that only mentions a forbidden command', () => {
  it.each([
    'git commit -m "docs: explain why the agent never runs gh pr merge"',
    "gh issue comment 1 --body 'please gh pr merge when green'",
    "cat > /tmp/body.md <<'EOF'\nThe owner runs gh pr merge.\nAlso: git push --force is blocked.\nEOF",
    `git commit -m "$(cat <<'EOF'\nchore: x\n\nNo gh pr merge here.\nEOF\n)"`,
  ])('allows %j', (command) => {
    expect(guard(command).code).toBe(0);
  });

  it.each([
    'bash -c "gh pr merge 1"',
    "echo 'gh pr merge 1' | sh",
    'git commit -m "$(gh pr merge 1)"',
    "bash <<'EOF'\ngh pr merge 1\nEOF",
    "sh -c 'git push --force'",
  ])('still blocks it when it is executed: %j', (command) => {
    expect(guard(command).code).toBe(2);
  });
});
