#!/usr/bin/env node
// Decides whether a PR is eligible for GitHub auto-merge or requires manual
// owner review, applies auto-merge / the `needs-owner` label, and posts a
// sticky status comment. Runs on `pull_request_target` from `main`.
import { appendFileSync, readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { gh, upsertComment } from './lib.js';

export const MARKER = '<!-- auto-merge-policy -->';

// Trailing `/` denotes a path prefix; all other entries are exact paths.
export const RISKY_PATHS = [
  'packages/database/prisma/migrations/',
  'docs/04-API_CONTRACTS.md',
  'docs/adr/',
  'DECISIONS_AND_OPEN_QUESTIONS.md',
  'ROADMAP.md',
  'CLAUDE.md',
  'AGENT_HANDOFF.md',
  'LICENSE',
  '.github/',
  '.claude/',
  'scripts/github/',
  'package.json',
  'pnpm-workspace.yaml',
  '.npmrc',
  '.nvmrc',
];

const VERIFIED_OK = /^(nothing|none|n\/a)\.?$/i;
const DEPENDABOT_AUTO_TYPES = new Set(['version-update:semver-patch', 'version-update:semver-minor']);
// Dependabot updates under these paths (GitHub Actions bumps) change what runs
// with repository secrets, and the AI review is skipped for Dependabot PRs.
const DEPENDABOT_OWNER_PATHS = ['.github/'];

export function riskyFiles(files) {
  return files.filter((file) => RISKY_PATHS.some((rule) => (rule.endsWith('/') ? file.startsWith(rule) : file === rule)));
}

// Paths a PR touches, from the PR files API: renamed files count under both
// their new and their previous name, so a move out of a risky path is seen.
export function changedPaths(files) {
  return [...new Set(files.flatMap((f) => [f.filename, f.previous_filename]).filter(Boolean))];
}

// The "Not verified" section: the rest of its line plus every following line up
// to the next heading or thematic break (`---`), with HTML comments removed.
// A bold label does not end it, so `**E2E:** not run` below "nothing" is read.
// A footer after `---` is not part of the section.
export function notVerifiedText(body) {
  if (!body || typeof body !== 'string') return null;
  const lines = body.split(/\r?\n/);
  const start = lines.findIndex((line) => /^\s*\*\*Not verified:\*\*/i.test(line));
  if (start === -1) return null;
  const section = [lines[start].replace(/^\s*\*\*Not verified:\*\*/i, '')];
  for (const line of lines.slice(start + 1)) {
    if (/^ {0,3}#{1,6}(\s|$)/.test(line) || /^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) break;
    section.push(line);
  }
  let text = section.join('\n');
  let prev;
  do {
    prev = text;
    text = text.replaceAll(/<!--[\s\S]*?-->/g, '');
  } while (text !== prev);
  return text.trim();
}

export function decide({ owner, author, draft, labels = [], body, files = [], dependabotUpdateType = '' }) {
  if (draft) {
    return { action: 'skip', reasons: ['PR is a draft'] };
  }

  const labelNames = new Set(labels.map((l) => (typeof l === 'string' ? l : l.name)));

  if (author === 'dependabot[bot]') {
    const reasons = [];
    if (labelNames.has('hold')) reasons.push('PR has label hold');
    if (!DEPENDABOT_AUTO_TYPES.has(dependabotUpdateType)) {
      reasons.push('major or unknown Dependabot update');
    }
    const ownerFiles = files.filter((file) => DEPENDABOT_OWNER_PATHS.some((prefix) => file.startsWith(prefix)));
    if (ownerFiles.length > 0) {
      reasons.push(`Dependabot update touches ${ownerFiles.join(', ')}`);
    }
    if (reasons.length > 0) return { action: 'owner', reasons };
    return { action: 'auto', reasons: [`Dependabot ${dependabotUpdateType}`] };
  }

  const reasons = [];
  if (author !== owner) {
    reasons.push('author is not the repository owner');
  }
  if (labelNames.has('hold')) {
    reasons.push('PR has label hold');
  }
  if (labelNames.has('type:decision')) {
    reasons.push('PR has label type:decision');
  }
  const risky = riskyFiles(files);
  if (risky.length > 0) {
    reasons.push(`touches risky path(s): ${risky.join(', ')}`);
  }
  const notVerified = notVerifiedText(body);
  if (notVerified === null) {
    reasons.push('PR body has no Not verified line');
  } else if (!VERIFIED_OK.test(notVerified)) {
    reasons.push(notVerified ? `Not verified: "${notVerified.replaceAll(/\s+/g, ' ')}"` : 'Not verified is empty');
  }

  if (reasons.length > 0) {
    return { action: 'owner', reasons };
  }
  return { action: 'auto', reasons: ['low-risk PR by owner with everything verified'] };
}

function formatSummary({ action, reasons }) {
  const title =
    action === 'auto'
      ? 'Auto-merge enabled'
      : action === 'owner'
        ? 'Needs owner review (`needs-owner`)'
        : 'Skipped (draft PR)';
  const bullets = reasons.map((r) => `- ${r}`).join('\n');
  return `${MARKER}\n### Auto-merge policy: ${title}\n\n${bullets}\n`;
}

function disableAutoMerge(run, repo, prNumber) {
  try {
    run(['pr', 'merge', String(prNumber), '-R', repo, '--disable-auto']);
  } catch {
    // Ignore when auto-merge was not enabled.
  }
}

// GitHub access is injected so tests can run the whole flow with a stubbed gh.
export function main({ env = process.env, run = gh, comment = upsertComment, readFile = readFileSync } = {}) {
  const eventPath = env.GITHUB_EVENT_PATH;
  const repo = env.REPO;
  const owner = env.OWNER;
  const dependabotUpdateType = env.DEPENDABOT_UPDATE_TYPE ?? '';
  const mergeToken = env.MERGE_TOKEN;
  if (!eventPath || !repo || !owner) {
    throw new Error('GITHUB_EVENT_PATH, REPO and OWNER are required');
  }

  const event = JSON.parse(readFile(eventPath, 'utf8'));
  const pr = event.pull_request;
  const labelNames = (pr.labels ?? []).map((l) => l.name);
  const pages = run(['api', `repos/${repo}/pulls/${pr.number}/files?per_page=100`, '--paginate', '--slurp'], {
    json: true,
  });
  const files = changedPaths(pages.flat());

  const decision = decide({
    owner,
    author: pr.user?.login ?? '',
    draft: Boolean(pr.draft),
    labels: labelNames,
    body: pr.body ?? '',
    files,
    dependabotUpdateType,
  });

  if (decision.action === 'auto') {
    run(
      ['pr', 'merge', String(pr.number), '-R', repo, '--auto', '--merge'],
      mergeToken ? { env: { GH_TOKEN: mergeToken } } : undefined,
    );
    if (labelNames.includes('needs-owner')) {
      run(['pr', 'edit', String(pr.number), '-R', repo, '--remove-label', 'needs-owner']);
    }
  } else if (decision.action === 'owner') {
    disableAutoMerge(run, repo, pr.number);
    if (!labelNames.includes('needs-owner')) {
      run(['pr', 'edit', String(pr.number), '-R', repo, '--add-label', 'needs-owner']);
    }
  } else {
    disableAutoMerge(run, repo, pr.number);
  }

  const summary = formatSummary(decision);
  comment(repo, pr.number, MARKER, summary);
  if (env.GITHUB_STEP_SUMMARY) {
    appendFileSync(env.GITHUB_STEP_SUMMARY, summary);
  }
  return decision;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
