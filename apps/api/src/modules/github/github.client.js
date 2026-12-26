import { dateTimeSchema } from '@devpilot/contracts';
import { z } from 'zod';

import { gitHubAccessRefused, gitHubRateLimited, gitHubRepositoryNotFound, gitHubUnavailable } from './github.errors.js';

/** The only address this client calls, and the only one that gets the token (ADR-006). */
const API_ORIGIN = 'https://api.github.com';
const TIMEOUT_MS = 8000;
const MAX_REDIRECTS = 3;
const MAX_BODY_BYTES = 10 * 1024 * 1024;
/** GitHub lists pull requests among the issues, so a full page is read and filtered. */
const ISSUES_PAGE = 100;

const userSchema = z.object({ login: z.string() }).nullish();
const repositorySchema = z.object({
  full_name: z.string().regex(/^[\w-]+\/[\w.-]+$/),
  private: z.boolean(),
});
const issueShape = { number: z.int().positive(), title: z.string(), user: userSchema, updated_at: dateTimeSchema };
const pullRequestsSchema = z.array(z.object({ ...issueShape, draft: z.boolean().optional() }));
const issuesSchema = z.array(z.object({ ...issueShape, pull_request: z.unknown().optional() }));
const commitsSchema = z.array(
  z.object({
    sha: z.string(),
    author: z.object({ login: z.string().optional() }).nullish(),
    commit: z.object({
      message: z.string(),
      author: z.object({ name: z.string().optional() }).nullish(),
      committer: z.object({ date: dateTimeSchema.optional() }).nullish(),
    }),
  }),
);

function isRateLimited({ status, headers }) {
  if (status === 429) return true;
  return status === 403 && (headers.get('x-ratelimit-remaining') === '0' || headers.has('retry-after'));
}

async function readJson(response) {
  const chunks = [];
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) throw new Error('The answer of GitHub is too large');
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

/**
 * Reads repositories from the GitHub REST API (ADR-006). Read-only: it sends
 * nothing but GET. Failures are `ApiError`s that never contain the token.
 *
 * @param {{ token?: string | null, fetch?: typeof fetch, timeoutMs?: number }} [options]
 */
export function createGitHubClient({ token = null, fetch = globalThis.fetch, timeoutMs = TIMEOUT_MS } = {}) {
  const headers = {
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };

  /** Follows redirects (a renamed repository) within the API only, so the token goes nowhere else. */
  async function request(path) {
    const signal = AbortSignal.timeout(timeoutMs);
    let url = new URL(path, API_ORIGIN);
    for (let redirects = 0; redirects <= MAX_REDIRECTS; redirects += 1) {
      const response = await fetch(url.href, { headers, redirect: 'manual', signal });
      const location = response.status >= 300 && response.status < 400 ? response.headers.get('location') : null;
      if (location === null) return response;
      await response.body?.cancel();
      url = new URL(location, url);
      if (url.origin !== API_ORIGIN) throw new Error('GitHub redirected to another site');
    }
    throw new Error('GitHub redirected too many times');
  }

  /**
   * The parsed answer. `otherwise` maps an HTTP status to a function that
   * gives the result for it; any other failure is thrown.
   */
  async function read(path, schema, otherwise = {}) {
    let failure;
    try {
      const response = await request(path);
      if (response.ok) return schema.parse(await readJson(response));
      await response.body?.cancel();
      if (isRateLimited(response)) failure = gitHubRateLimited();
      else if (Object.hasOwn(otherwise, response.status)) return otherwise[response.status]();
      else if ([401, 403].includes(response.status)) failure = gitHubAccessRefused();
      else failure = gitHubUnavailable(new Error(`GitHub answered ${response.status}`));
    } catch (error) {
      failure = gitHubUnavailable(error);
    }
    throw failure;
  }

  /** A list that is turned off or not allowed is null: it must not look empty. */
  const NOT_GIVEN = { 403: () => null, 404: () => null, 410: () => null };

  return {
    /** The repository under its current name, also when `owner/name` is an old one. */
    async getRepository({ owner, name }) {
      const missing = () => null;
      const repository = await read(`/repos/${owner}/${name}`, repositorySchema, { 404: missing, 451: missing });
      if (repository === null) throw gitHubRepositoryNotFound();
      return { fullName: repository.full_name, isPrivate: repository.private };
    },

    /** Open pull requests, the latest updated first: at most `limit`. */
    async listPullRequests(fullName, limit) {
      const items = await read(
        `/repos/${fullName}/pulls?state=open&sort=updated&direction=desc&per_page=${limit}`,
        pullRequestsSchema,
        NOT_GIVEN,
      );
      return items?.map((item) => ({ ...toIssue(item), isDraft: item.draft ?? false })) ?? null;
    },

    /** Open issues without the pull requests; `complete` is false when GitHub has more pages. */
    async listIssues(fullName) {
      const items = await read(
        `/repos/${fullName}/issues?state=open&sort=updated&direction=desc&per_page=${ISSUES_PAGE}`,
        issuesSchema,
        NOT_GIVEN,
      );
      if (items === null) return null;
      return {
        items: items.filter((item) => !item.pull_request).map(toIssue),
        complete: items.length < ISSUES_PAGE,
      };
    },

    /** The latest commits of the default branch; none in an empty repository (409). */
    async listCommits(fullName, limit) {
      const items = await read(`/repos/${fullName}/commits?per_page=${limit}`, commitsSchema, {
        ...NOT_GIVEN,
        409: () => [],
      });
      return (
        items?.map(({ sha, author, commit }) => ({
          sha,
          title: commit.message.trimStart().split(/\r?\n/, 1)[0],
          author: author?.login || commit.author?.name || null,
          committedAt: commit.committer?.date ?? null,
        })) ?? null
      );
    },
  };
}

function toIssue({ number, title, user, updated_at: updatedAt }) {
  return { number, title, author: user?.login || null, updatedAt };
}
