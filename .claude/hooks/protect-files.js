// PreToolUse hook for Edit/Write: blocks hand edits to files that must only be
// changed by their tools. Exit code 2 blocks the edit and tells Claude why.
//
// - Prisma migrations merged to main: never rewrite an applied migration; add a
//   new one with `pnpm db:migrate` (a migration still only on the issue branch
//   may be edited);
// - pnpm-lock.yaml: changes only through pnpm;
// - the generated Prisma Client: regenerate with `pnpm --filter @devpilot/database generate`.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const input = JSON.parse(readFileSync(0, 'utf8') || '{}');
const file = input.tool_input?.file_path ?? input.tool_input?.notebook_path;
const root = process.env.CLAUDE_PROJECT_DIR || input.cwd || process.cwd();
if (!file) process.exit(0);

const relative = path.relative(root, path.resolve(root, file)).split(path.sep).join('/');
if (relative.startsWith('..')) process.exit(0);

function block(reason) {
  process.stderr.write(`Blocked by .claude/hooks/protect-files.js: ${relative}: ${reason}\n`);
  process.exit(2);
}

function onMain(rel) {
  return ['origin/main', 'main'].some((ref) => {
    try {
      execFileSync('git', ['cat-file', '-e', `${ref}:${rel}`], { cwd: root, stdio: 'ignore' });
      return true;
    } catch {
      return false;
    }
  });
}

if (relative === 'pnpm-lock.yaml' || relative.endsWith('/pnpm-lock.yaml')) {
  block('the lockfile changes only through pnpm (install, add, remove, update).');
}

if (/(^|\/)generated\/client\//.test(relative)) {
  block('generated Prisma Client; change prisma/schema.prisma and run `pnpm --filter @devpilot/database generate`.');
}

if (/(^|\/)prisma\/migrations\/[^/]+\/migration\.sql$/.test(relative) && onMain(relative)) {
  block(
    'migrations merged to main are immutable. Change prisma/schema.prisma and create a new migration with `pnpm db:migrate`.',
  );
}
