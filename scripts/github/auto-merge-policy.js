#!/usr/bin/env node
// Decides whether a PR is eligible for GitHub auto-merge or requires manual
// owner review, applies auto-merge / the `needs-owner` label, and posts a
// sticky status comment. Runs from `main` on `workflow_run` after the
// "Auto-merge trigger" workflow (`pull_request`) completes; it never checks out
// or runs PR code. GitHub blocks `pull_request_target` on public repositories.
import { appendFileSync, readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { gh, upsertComment } from './lib.js';

export const MARKER = '<!-- auto-merge-policy -->';

// Trailing `/` denotes a path prefix; all other entries are exact paths.
//
// Owner-only paths: a PR touching one always gets `needs-owner`. They control
// the review gate itself (workflows, hooks, this script, agent instructions)
// or record accepted decisions, so the AI review must not approve them.
export const RISKY_PATHS = [
  'DECISIONS_AND_OPEN_QUESTIONS.md',
  'docs/adr/',
  'CLAUDE.md',
  'AGENT_HANDOFF.md',
  'LICENSE',
  '.github/',
  '.claude/',
  'scripts/github/',
];

// AI-gated paths (issue #98): sensitive, but routine in slice work. A PR
// touching them still gets auto-merge; GitHub merges only after the required
// checks pass, and the AI review applies extra checks to these paths.
export const AI_GATED_PATHS = [
  'packages/database/prisma/migrations/',
  'docs/04-API_CONTRACTS.md',
  'ROADMAP.md',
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

const matches = (rules) => (file) => rules.some((rule) => (rule.endsWith('/') ? file.startsWith(rule) : file === rule));

/** Files on owner-only paths. */
export function riskyFiles(files) {
  return files.filter(matches(RISKY_PATHS));
}

/** Files on AI-gated paths. */
export function aiGatedFiles(files) {
  return files.filter(matches(AI_GATED_PATHS));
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
    reasons.push(`touches owner-only path(s): ${risky.join(', ')}`);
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
  const gated = aiGatedFiles(files);
  if (gated.length > 0) {
    return {
      action: 'auto',
      reasons: [`PR by owner with everything verified; AI review gates the merge of: ${gated.join(', ')}`],
    };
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

const UPDATE_TYPE_RANK = ['version-update:semver-patch', 'version-update:semver-minor', 'version-update:semver-major'];

// Dependabot writes `update-type: version-update:semver-<level>` into its commit
// metadata. A grouped update lists several; the riskiest one counts. Returns ''
// when no known update type is found.
export function parseDependabotUpdateType(messages) {
  let rank = -1;
  for (const message of messages) {
    for (const [, type] of message.matchAll(/^\s*update-type:\s*(\S+)\s*$/gm)) {
      const typeRank = UPDATE_TYPE_RANK.indexOf(type);
      if (typeRank === -1) return '';
      rank = Math.max(rank, typeRank);
    }
  }
  return rank === -1 ? '' : UPDATE_TYPE_RANK[rank];
}

// The PR a `workflow_run` event belongs to. `pull_requests` is empty for PRs from
// forks, so fall back to the open PR whose head is the run's branch and commit.
export function findPullNumber(workflowRun, repo, run) {
  const listed = workflowRun.pull_requests ?? [];
  if (listed.length > 0) {
    return (listed.find((p) => p.base?.ref === 'main') ?? listed[0]).number;
  }
  const headOwner = workflowRun.head_repository?.owner?.login;
  const branch = workflowRun.head_branch;
  if (!headOwner || !branch) return null;
  const open = run(['api', `repos/${repo}/pulls?state=open&head=${headOwner}:${branch}&per_page=100`], { json: true });
  return open.find((p) => p.head?.sha === workflowRun.head_sha)?.number ?? null;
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
  const mergeToken = env.MERGE_TOKEN;
  if (!eventPath || !repo || !owner) {
    throw new Error('GITHUB_EVENT_PATH, REPO and OWNER are required');
  }

  const event = JSON.parse(readFile(eventPath, 'utf8'));
  const workflowRun = event.workflow_run;
  if (!workflowRun) {
    throw new Error('expected a workflow_run event');
  }
  const number = findPullNumber(workflowRun, repo, run);
  if (!number) {
    return finish(env, { action: 'none', reasons: [`no open PR for ${workflowRun.head_branch} at ${workflowRun.head_sha}`] });
  }
  // Read the PR now rather than trusting the event: labels and body may have changed.
  const pr = run(['api', `repos/${repo}/pulls/${number}`], { json: true });
  if (pr.state !== 'open') {
    return finish(env, { action: 'none', reasons: [`PR #${number} is ${pr.state}`] });
  }
  if (pr.head?.sha !== workflowRun.head_sha) {
    return finish(env, { action: 'none', reasons: [`PR #${number} head moved on; a newer run follows`] });
  }
  const author = pr.user?.login ?? '';
  let dependabotUpdateType = '';
  if (author === 'dependabot[bot]') {
    const commits = run(['api', `repos/${repo}/pulls/${number}/commits?per_page=100`], { json: true });
    dependabotUpdateType = parseDependabotUpdateType(commits.map((c) => c.commit?.message ?? ''));
  }
  const labelNames = (pr.labels ?? []).map((l) => l.name);
  const pages = run(['api', `repos/${repo}/pulls/${pr.number}/files?per_page=100`, '--paginate', '--slurp'], {
    json: true,
  });
  const files = changedPaths(pages.flat());

  const decision = decide({
    owner,
    author,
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
  return finish(env, decision, summary);
}

function finish(env, decision, summary = `### Auto-merge policy: nothing to do\n\n- ${decision.reasons.join('\n- ')}\n`) {
  if (env.GITHUB_STEP_SUMMARY) {
    appendFileSync(env.GITHUB_STEP_SUMMARY, summary);
  }
  return decision;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
