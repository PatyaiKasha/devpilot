import { GITHUB_WEB_ORIGIN, parseGitHubRepositoryUrl, PROJECT_GITHUB_LIMITS } from '@devpilot/contracts';

import { isUuid } from '../../common/ids.js';
import { projectNotFound } from '../projects/project.errors.js';

import { gitHubRepositoryRequired } from './github.errors.js';

/** Without a token GitHub allows 60 requests an hour, and one answer takes four. */
export const CACHE_MS = 60_000;
const CACHE_MAX = 100;
const { ITEMS_MAX, TITLE_MAX, AUTHOR_MAX } = PROJECT_GITHUB_LIMITS;

function cut(text, max) {
  return text !== null && text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

/** One list of the answer, with links built here: an address from GitHub's answer is never passed on. */
function toList(items, toUrl, complete = true) {
  return {
    items: items
      .slice(0, ITEMS_MAX)
      .map((item) => ({ ...item, title: cut(item.title, TITLE_MAX), author: cut(item.author, AUTHOR_MAX), url: toUrl(item) })),
    hasMore: items.length > ITEMS_MAX || !complete,
  };
}

/**
 * The GitHub data of a project (contract §7.10, ADR-006). Nothing is stored:
 * answers are kept in memory for a minute, and requests for the same
 * repository at the same time share one. Failures are not kept.
 *
 * @param {{ projects: { findById: (ownerId: string, id: string) => Promise<object | null> },
 *   client: ReturnType<typeof import('./github.client.js').createGitHubClient>, now?: () => number }} deps
 */
export function createGitHubService({ projects, client, now = Date.now }) {
  /** @type {Map<string, { answer: Promise<object>, expiresAt: number }>} */
  const cache = new Map();

  async function load(reference) {
    // First and alone: it resolves a renamed repository, and a missing one costs one request.
    const { fullName, isPrivate } = await client.getRepository(reference);
    const [pullRequests, issues, commits] = await Promise.all([
      client.listPullRequests(fullName, ITEMS_MAX + 1),
      client.listIssues(fullName),
      client.listCommits(fullName, ITEMS_MAX + 1),
    ]);
    const url = `${GITHUB_WEB_ORIGIN}/${fullName}`;
    return {
      repository: { fullName, url, isPrivate },
      pullRequests: pullRequests && toList(pullRequests, ({ number }) => `${url}/pull/${number}`),
      issues: issues && toList(issues.items, ({ number }) => `${url}/issues/${number}`, issues.complete),
      commits: commits && toList(commits, ({ sha }) => `${url}/commit/${sha}`),
      fetchedAt: new Date(now()).toISOString(),
    };
  }

  function loadCached(reference) {
    const key = `${reference.owner}/${reference.name}`.toLowerCase();
    const known = cache.get(key);
    if (known && known.expiresAt > now()) return known.answer;

    const entry = { answer: load(reference), expiresAt: now() + CACHE_MS };
    cache.delete(key);
    cache.set(key, entry);
    if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value);
    entry.answer.catch(() => {
      if (cache.get(key) === entry) cache.delete(key);
    });
    return entry.answer;
  }

  return {
    async getProjectGitHub(actor, projectId) {
      const project = isUuid(projectId) ? await projects.findById(actor.id, projectId) : null;
      if (!project) throw projectNotFound();
      const reference = parseGitHubRepositoryUrl(project.repositoryUrl);
      if (!reference) throw gitHubRepositoryRequired();
      return loadCached(reference);
    },
  };
}
