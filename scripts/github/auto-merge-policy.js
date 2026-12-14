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

export function riskyFiles(files) {
  return files.filter((file) => RISKY_PATHS.some((rule) => (rule.endsWith('/') ? file.startsWith(rule) : file === rule)));
}

export function notVerifiedText(body) {
  if (!body || typeof body !== 'string') return null;
  const match = body.match(/^\s*\*\*Not verified:\*\*(.*)$/im);
  if (!match) return null;
  let text = match[1];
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
    reasons.push(notVerified ? `Not verified: "${notVerified}"` : 'Not verified is empty');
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

function disableAutoMerge(repo, prNumber) {
  try {
    gh(['pr', 'merge', String(prNumber), '-R', repo, '--disable-auto']);
  } catch {
    // Ignore when auto-merge was not enabled.
  }
}

function main() {
  const eventPath = process.env.GITHUB_EVENT_PATH;
  const repo = process.env.REPO;
  const owner = process.env.OWNER;
  const dependabotUpdateType = process.env.DEPENDABOT_UPDATE_TYPE ?? '';
  const mergeToken = process.env.MERGE_TOKEN;
  if (!eventPath || !repo || !owner) {
    throw new Error('GITHUB_EVENT_PATH, REPO and OWNER are required');
  }

  const event = JSON.parse(readFileSync(eventPath, 'utf8'));
  const pr = event.pull_request;
  const labelNames = (pr.labels ?? []).map((l) => l.name);
  const files = gh(['api', `repos/${repo}/pulls/${pr.number}/files?per_page=100`, '--paginate', '--jq', '.[].filename'])
    .split('\n')
    .filter(Boolean);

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
    gh(
      ['pr', 'merge', String(pr.number), '-R', repo, '--auto', '--merge'],
      mergeToken ? { env: { GH_TOKEN: mergeToken } } : undefined,
    );
    if (labelNames.includes('needs-owner')) {
      gh(['pr', 'edit', String(pr.number), '-R', repo, '--remove-label', 'needs-owner']);
    }
  } else if (decision.action === 'owner') {
    disableAutoMerge(repo, pr.number);
    if (!labelNames.includes('needs-owner')) {
      gh(['pr', 'edit', String(pr.number), '-R', repo, '--add-label', 'needs-owner']);
    }
  } else {
    disableAutoMerge(repo, pr.number);
  }

  const summary = formatSummary(decision);
  upsertComment(repo, pr.number, MARKER, summary);
  if (process.env.GITHUB_STEP_SUMMARY) {
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
