#!/usr/bin/env node
// Closes the issues that merged PRs name with `Closes #N` (issue #104). GitHub
// does not close them when auto-merge was enabled with GITHUB_TOKEN, and such a
// merge starts no `pull_request: closed` or `push` workflow either. So this is a
// sweep over recently merged PRs, not a reaction to one merge: a run that comes
// too early is made up for by the next one.
// Usage: REPO=<owner>/<name> node scripts/github/close-linked-issues.js [--dry-run]
import { pathToFileURL } from 'node:url';
import { gh } from './lib.js';

const WINDOW_DAYS = 7;

const QUERY = `query($owner: String!, $name: String!) {
  repository(owner: $owner, name: $name) {
    pullRequests(states: MERGED, baseRefName: "main", first: 50, orderBy: { field: UPDATED_AT, direction: DESC }) {
      nodes {
        number
        mergedAt
        closingIssuesReferences(first: 20) {
          nodes {
            number
            state
            repository { nameWithOwner }
            timelineItems(itemTypes: [CLOSED_EVENT], last: 1) {
              nodes { ... on ClosedEvent { createdAt } }
            }
          }
        }
      }
    }
  }
}`;

// Returns [{ issue, pr }], one entry per issue. An issue that was closed after
// the merge and is open again was reopened by someone: it stays open.
export function issuesToClose(pulls, { repo, now = Date.now() }) {
  const since = now - WINDOW_DAYS * 24 * 60 * 60 * 1000;
  const result = new Map();
  for (const pr of pulls) {
    const mergedAt = Date.parse(pr.mergedAt);
    if (mergedAt < since) continue;
    for (const issue of pr.closingIssuesReferences.nodes) {
      if (issue.state !== 'OPEN' || issue.repository.nameWithOwner !== repo) continue;
      const closedAt = issue.timelineItems.nodes[0]?.createdAt;
      if (closedAt && Date.parse(closedAt) >= mergedAt) continue;
      if (!result.has(issue.number)) result.set(issue.number, { issue: issue.number, pr: pr.number });
    }
  }
  return [...result.values()];
}

// GitHub access is injected so tests can run the whole flow with a stubbed gh.
export function main({ env = process.env, run = gh, dryRun = false, now, log = console.log } = {}) {
  const repo = env.REPO;
  if (!repo) throw new Error('REPO is required');
  const [owner, name] = repo.split('/');
  const response = run(['api', 'graphql', '-f', `query=${QUERY}`, '-f', `owner=${owner}`, '-f', `name=${name}`], {
    json: true,
  });
  const found = issuesToClose(response.data.repository.pullRequests.nodes, { repo, now });
  for (const { issue, pr } of found) {
    if (!dryRun) {
      run(['issue', 'close', String(issue), '-R', repo, '--reason', 'completed', '--comment', `Closed by the merge of #${pr}.`]);
    }
    log(`${dryRun ? '[dry-run] ' : ''}closed #${issue} (PR #${pr})`);
  }
  if (found.length === 0) log('no linked issues to close');
  return found;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main({ dryRun: process.argv.includes('--dry-run') });
}
