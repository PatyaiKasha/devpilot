// SessionStart hook: prints a short orientation that Claude Code adds to the
// context on startup, resume, /clear and compaction: branch, linked issue, PR
// and checks, uncommitted changes. Every lookup is best-effort: without git,
// gh or network the line is skipped, and the hook never fails the session.
import { execFileSync } from 'node:child_process';

const cwd = process.env.CLAUDE_PROJECT_DIR || process.cwd();

function run(cmd, args) {
  try {
    return execFileSync(cmd, args, { cwd, encoding: 'utf8', timeout: 8000, stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return null;
  }
}

function json(cmd, args) {
  const out = run(cmd, args);
  try {
    return out ? JSON.parse(out) : null;
  } catch {
    return null;
  }
}

const branch = run('git', ['branch', '--show-current']);
if (branch === null) process.exit(0);

const lines = ['Repository state (from .claude/hooks/session-context.js):'];
const dirty = (run('git', ['status', '--porcelain']) ?? '').split('\n').filter(Boolean).length;
const counts = run('git', ['rev-list', '--left-right', '--count', 'origin/main...HEAD']);
const [behind, ahead] = counts ? counts.split(/\s+/).map(Number) : [];
const position = counts ? `, ${ahead} ahead / ${behind} behind origin/main` : '';
lines.push(`- Branch: ${branch || '(detached)'}${position}; ${dirty} uncommitted file(s)`);

const issue = Number(branch.match(/^[a-z]+\/(\d+)-/)?.[1]);
if (issue) {
  const data = json('gh', ['issue', 'view', String(issue), '--json', 'title,state']);
  // Without a working gh (no auth, no network, no remote) say nothing more.
  if (data) {
    lines.push(`- Issue #${issue} (${data.state.toLowerCase()}): ${data.title}`);
    const pr = json('gh', ['pr', 'view', '--json', 'number,state,statusCheckRollup']);
    if (pr) {
      const checks = pr.statusCheckRollup ?? [];
      const result = (c) => (c.conclusion || c.state || c.status || '').toUpperCase();
      const passed = checks.filter((c) => ['SUCCESS', 'NEUTRAL', 'SKIPPED'].includes(result(c))).length;
      const failed = checks.filter((c) => ['FAILURE', 'ERROR', 'CANCELLED', 'TIMED_OUT'].includes(result(c))).length;
      const pending = checks.length - passed - failed;
      lines.push(`- PR #${pr.number} (${pr.state.toLowerCase()}): checks ${passed} passed, ${failed} failed, ${pending} pending`);
    } else {
      lines.push('- No PR for this branch yet (open one with /handoff-pr)');
    }
  }
} else if (branch === 'main') {
  lines.push('- On main: pick the next issue in ROADMAP order and start it with /start-issue <N>');
}

console.log(lines.join('\n'));
