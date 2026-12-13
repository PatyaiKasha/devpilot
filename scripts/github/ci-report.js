#!/usr/bin/env node
// Waits for every workflow run on a PR's head commit, then prints a Markdown
// "Verification" block: job results, per-suite test counts from the CI log,
// open code-scanning alerts. Exit code 1 if anything failed or no tests ran.
// Usage: node scripts/github/ci-report.js [pr-number]   (default: this branch's PR)
import { execFileSync } from 'node:child_process';
import { gh, git, parseTestCounts, repoSlug } from './lib.js';

// Short errors (gh's first line) instead of a stack trace.
process.on('uncaughtException', (error) => {
  console.error(`✗ ${error.message}`);
  process.exit(1);
});

const repo = repoSlug();
// `gh pr view -R` needs an explicit PR: default to the current branch name.
const target = process.argv[2] ?? git('branch', '--show-current');
const pr = gh(['pr', 'view', target, '-R', repo, '--json', 'number,headRefOid'], { json: true });
const sha = pr.headRefOid;
const short = sha.slice(0, 7);

// Runs appear a few seconds after a push; wait up to ~2 minutes for the first.
let runs = [];
for (let attempt = 0; attempt < 24 && runs.length === 0; attempt += 1) {
  runs = gh(['run', 'list', '-R', repo, '--commit', sha, '--json', 'databaseId,workflowName,event'], { json: true });
  if (runs.length === 0) execFileSync('sleep', ['5']);
}
if (runs.length === 0) {
  console.error(`No workflow runs found for ${short}.`);
  process.exit(1);
}

const lines = [];
let ok = true;
for (const run of runs) {
  try {
    execFileSync('gh', ['run', 'watch', String(run.databaseId), '-R', repo, '--exit-status', '--interval', '10'], {
      stdio: 'ignore',
    });
  } catch {
    // the conclusion below tells what happened
  }
  const view = gh(['run', 'view', String(run.databaseId), '-R', repo, '--json', 'conclusion,jobs,url'], { json: true });
  const jobs = view.jobs.map((j) => `${j.name} ${j.conclusion === 'success' ? '✓' : `✗ (${j.conclusion})`}`).join('; ');
  if (view.conclusion !== 'success') ok = false;
  lines.push(`- ${run.workflowName} ${view.conclusion === 'success' ? 'green' : view.conclusion} on ${short}: ${jobs}`);

  const log = view.jobs.some((j) => /test/i.test(j.name)) ? gh(['run', 'view', String(run.databaseId), '-R', repo, '--log']) : '';
  const suites = parseTestCounts(log);
  if (suites.length > 0) {
    const text = suites.map((s) => `${s.suite} ${s.passed}/${s.tests} (${s.files} files)`).join(', ');
    lines.push(`- Tests actually ran (CI log): ${text}`);
    if (suites.some((s) => s.failed > 0 || s.tests === 0)) ok = false;
  } else if (log) {
    lines.push('- ⚠ No Vitest summary found in the test job log');
    ok = false;
  }
}

try {
  const alerts = gh(
    ['api', `repos/${repo}/code-scanning/alerts?ref=refs/pull/${pr.number}/merge&state=open&per_page=100`],
    { json: true },
  );
  lines.push(`- Code scanning: ${alerts.length} open alert(s) on the PR`);
  if (alerts.length > 0) ok = false;
} catch {
  lines.push('- Code scanning: no analysis for this PR');
}

console.log(lines.join('\n'));
process.exit(ok ? 0 : 1);
