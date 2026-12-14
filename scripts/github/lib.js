// Shared helpers for the GitHub workflow scripts (used by the Claude Code
// skills /start-issue and /handoff-pr, and by the PR automation workflows).
// Pure functions are exported for tests; everything that talks to GitHub goes
// through the `gh` CLI.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const PROJECT = { owner: 'PatyaiKasha', number: '1' };

export function gh(args, { json = false, env } = {}) {
  let out;
  const options = { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 << 20 };
  if (env) options.env = { ...process.env, ...env };
  try {
    out = execFileSync('gh', args, options);
  } catch (error) {
    // Keep the first line of gh's message, not the whole usage text and stack.
    const reason = String(error.stderr || error.message).trim().split('\n')[0];
    const wrapped = new Error(`gh ${args.slice(0, 3).join(' ')}: ${reason}`);
    wrapped.status = error.status;
    throw wrapped;
  }
  return json ? JSON.parse(out) : out;
}

export function upsertComment(repo, number, marker, body) {
  const pages = gh(['api', `repos/${repo}/issues/${number}/comments?per_page=100`, '--paginate', '--slurp'], {
    json: true,
  });
  const comments = pages.flat();
  const existing = comments.find((c) => c.user?.login === 'github-actions[bot]' && c.body?.includes(marker));
  const dir = mkdtempSync(join(tmpdir(), 'devpilot-comment-'));
  const payloadFile = join(dir, 'payload.json');
  try {
    writeFileSync(payloadFile, JSON.stringify({ body }));
    if (existing) {
      gh(['api', '-X', 'PATCH', `repos/${repo}/issues/comments/${existing.id}`, '--input', payloadFile]);
    } else {
      gh(['api', '-X', 'POST', `repos/${repo}/issues/${number}/comments`, '--input', payloadFile]);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

export function git(...args) {
  return execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}

export function repoSlug() {
  return gh(['repo', 'view', '--json', 'nameWithOwner', '--jq', '.nameWithOwner']).trim();
}

const BRANCH_TYPES = new Set(['feat', 'fix', 'chore', 'ci', 'docs', 'test', 'refactor']);

// Conventional titles keep their type; slice titles ("S0: API skeleton (Fastify, …)")
// become feat. Parenthesised details are dropped.
//   (8, "feat(contracts): core schemas & enums") -> "feat/8-core-schemas-enums"
//   (10, "S0: API skeleton (Fastify, config)")   -> "feat/10-api-skeleton"
export function branchName(number, title, maxWords = 5) {
  const match = title.match(/^(\w+)(?:\([^)]*\))?!?:\s*(.*)$/);
  const type = match && BRANCH_TYPES.has(match[1]) ? match[1] : 'feat';
  const subject = (match && BRANCH_TYPES.has(match[1]) ? match[2] : title.replace(/^S\d+\s*[:—-]\s*/, ''))
    .replaceAll(/\([^)]*\)/g, ' ');
  const slug = subject
    .normalize('NFKD')
    .replaceAll(/\p{M}/gu, '')
    .toLowerCase()
    .replaceAll(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, maxWords)
    .join('-');
  return slug ? `${type}/${number}-${slug}` : `${type}/${number}`;
}

export function sliceOf(labels) {
  const label = labels.map((l) => (typeof l === 'string' ? l : l.name)).find((n) => /^slice:S\d$/.test(n));
  return label ? label.slice('slice:'.length) : null;
}

export function issueFromBranch(branch) {
  return Number(branch.match(/^[a-z]+\/(\d+)-/)?.[1]) || null;
}

// `gh run view --log` prints colour codes either raw (ESC) or as the literal text "^[".
const ANSI = new RegExp(String.raw`(?:\u001B|\^\[)\[[0-9;]*m`, 'g');

// Extracts Vitest summaries from a GitHub Actions log ("pnpm -r test" prefixes
// workspace output with "packages/<name> test:"; repository-level tests have
// no prefix). Returns [{ suite, files, tests, passed, failed }].
export function parseTestCounts(log) {
  const count = (text, word) => Number(text.match(new RegExp(String.raw`(\d+) ${word}`))?.[1] ?? 0);
  const results = [];
  let pending = null;
  for (const raw of log.split('\n')) {
    const line = raw.replaceAll(ANSI, '').replace(/^.*?\d{4}-\d\d-\d\dT[\d:.]+Z\s?/, '');
    const suite = line.match(/^((?:apps|packages)\/[\w-]+) test:/)?.[1] ?? 'repository (test:repo)';
    const files = line.match(/\bTest Files\s+(.*)\((\d+)\)\s*$/);
    if (files) {
      pending = { suite, files: Number(files[2]) };
      continue;
    }
    const tests = line.match(/\bTests\s+(.*)\((\d+)\)\s*$/);
    if (tests && pending?.suite === suite) {
      const [, summary, total] = tests;
      results.push({ ...pending, tests: Number(total), passed: count(summary, 'passed'), failed: count(summary, 'failed') });
      pending = null;
    }
  }
  return results;
}
