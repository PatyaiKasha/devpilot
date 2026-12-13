// Runs a Claude Code hook script the way the harness does: JSON on stdin,
// verdict in the exit code (2 = block / report to Claude), message on stderr.
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

export function runHook(name, input, env = {}) {
  const baseEnv = { ...process.env };
  delete baseEnv.GIT_AUTHOR_EMAIL;
  delete baseEnv.CLAUDE_PROJECT_DIR;
  const result = spawnSync('node', [path.join(repoRoot, '.claude/hooks', name)], {
    input: JSON.stringify(input),
    encoding: 'utf8',
    env: { ...baseEnv, ...env },
  });
  return { code: result.status, stderr: result.stderr };
}
