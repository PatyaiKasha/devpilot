// PostToolUse hook for Edit/Write: runs `eslint --fix` on the edited JS file.
// Remaining errors are reported to Claude (exit code 2) so they get fixed now,
// not in CI. Never fails the session on its own problems.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

const input = JSON.parse(readFileSync(0, 'utf8') || '{}');
const file = input.tool_input?.file_path;
const root = process.env.CLAUDE_PROJECT_DIR || input.cwd || process.cwd();
const eslint = path.join(root, 'node_modules', '.bin', 'eslint');

const relative = file ? path.relative(root, file) : '';
const lintable =
  /\.(c|m)?jsx?$/.test(relative) &&
  !relative.startsWith('..') &&
  !path.isAbsolute(relative) &&
  !/(^|\/)(node_modules|handoff)\//.test(relative);

if (!lintable || !existsSync(eslint) || !existsSync(file)) process.exit(0);

const result = spawnSync(eslint, ['--fix', '--no-warn-ignored', file], { cwd: root, encoding: 'utf8' });

if (result.status === 1) {
  process.stderr.write(`ESLint errors remain in ${relative} after --fix:\n${result.stdout}`);
  process.exit(2);
}
