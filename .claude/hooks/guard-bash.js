// PreToolUse hook for Bash: enforces the repository workflow rules that must
// not depend on the agent remembering them (see CLAUDE.md, "Workflow").
// Exit code 2 blocks the command and shows stderr to Claude.
//
// Only executable text is checked (see lib/shell-text.js): a commit message or
// a PR body that mentions a forbidden command does not trigger a block.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { executableText, segments } from './lib/shell-text.js';

const NOREPLY = /^\d+\+[\w-]+@users\.noreply\.github\.com$/;

const input = JSON.parse(readFileSync(0, 'utf8') || '{}');
const command = input.tool_input?.command ?? '';
const cwd = input.cwd || process.env.CLAUDE_PROJECT_DIR || process.cwd();

function git(...args) {
  try {
    return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return '';
  }
}

function block(reason) {
  process.stderr.write(`Blocked by .claude/hooks/guard-bash.js: ${reason}\n`);
  process.exit(2);
}

// Author overrides are read from the original command: their values are quoted.
const authorOverride =
  command.match(/--author[=\s]+["']?[^<"']*<([^>]+)>/)?.[1] ?? command.match(/-c\s+["']?user\.email=([^\s"']+)/)?.[1];

for (const segment of segments(executableText(command))) {
  if (/\bgh\s+pr\s+merge\b/.test(segment)) {
    block('the agent never merges PRs; the owner merges.');
  }

  if (/\bgit\b.*\bpush\b/.test(segment)) {
    // Quotes are kept when an interpreter runs the text (`sh -c 'git push -f'`).
    const tokens = segment.replaceAll(/["']/g, '').split(/\s+/);
    const args = tokens.slice(tokens.indexOf('push') + 1);
    if (args.some((a) => /^(-f|--force|--force-with-lease|--force-if-includes)(=|$)/.test(a) || /^\+/.test(a))) {
      block('force-push is not allowed (the main ruleset blocks it too).');
    }
    const refspecs = args.filter((a) => !a.startsWith('-')).slice(1); // first non-flag is the remote
    const targetsMain = refspecs.some((r) => /(^|:)(refs\/heads\/)?main$/.test(r));
    const onMain = refspecs.length === 0 && git('branch', '--show-current') === 'main';
    if (targetsMain || onMain) {
      block('pushing to main is not allowed; push the issue branch and open a PR.');
    }
  }

  if (/\bgit\b.*\bcommit\b/.test(segment) && !/\bgit\s+(log|show|rev-parse|cat-file)\b/.test(segment)) {
    const email = authorOverride ?? process.env.GIT_AUTHOR_EMAIL ?? git('config', 'user.email');
    if (!NOREPLY.test(email)) {
      block(
        `commit author email "${email || '(unset)'}" is not a GitHub noreply address. ` +
          'Set the noreply email as the local git user.email before committing.',
      );
    }
  }
}
