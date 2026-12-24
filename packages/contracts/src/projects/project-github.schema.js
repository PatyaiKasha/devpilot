import { z } from 'zod';

import { successResponseSchema } from '../common/api-response.schema.js';
import { dateTimeSchema } from '../common/timestamp.schema.js';

export const GITHUB_WEB_ORIGIN = 'https://github.com';

/** Limits of the GitHub data of a project (contract §7.10). Longer text is cut by the server. */
export const PROJECT_GITHUB_LIMITS = Object.freeze({ ITEMS_MAX: 5, TITLE_MAX: 300, AUTHOR_MAX: 100 });

const OWNER = /^[A-Za-z0-9][A-Za-z0-9_-]{0,99}$/;
const NAME = /^(?!\.{1,2}$)[A-Za-z0-9._-]{1,100}$/;

/**
 * The repository a project's `repositoryUrl` points to (contract §7.10), or
 * null when it is not an address of a repository on github.com. A page inside
 * the repository, `.git` at the end and `www.` are accepted.
 *
 * @param {string | null} url
 * @returns {{ owner: string, name: string } | null}
 */
export function parseGitHubRepositoryUrl(url) {
  if (!url || !URL.canParse(url)) return null;
  const { protocol, host, pathname } = new URL(url);
  if (!['http:', 'https:'].includes(protocol) || !['github.com', 'www.github.com'].includes(host)) return null;
  const [owner, repository = ''] = pathname.split('/').slice(1);
  const name = repository.replace(/\.git$/, '');
  return OWNER.test(owner) && NAME.test(name) ? { owner, name } : null;
}

/** A link to a page of github.com, never to another site. */
const gitHubUrlSchema = z.url().startsWith(`${GITHUB_WEB_ORIGIN}/`);
const titleSchema = z.string().max(PROJECT_GITHUB_LIMITS.TITLE_MAX);
const authorSchema = z.string().min(1).max(PROJECT_GITHUB_LIMITS.AUTHOR_MAX).nullable();

/** `hasMore`: GitHub has more entries than listed. */
const listOf = (itemSchema) =>
  z.strictObject({ items: z.array(itemSchema).max(PROJECT_GITHUB_LIMITS.ITEMS_MAX), hasMore: z.boolean() });

const issueShape = {
  number: z.int().positive(),
  title: titleSchema,
  url: gitHubUrlSchema,
  author: authorSchema,
  updatedAt: dateTimeSchema,
};

export const gitHubPullRequestSchema = z.strictObject({ ...issueShape, isDraft: z.boolean() });
export const gitHubIssueSchema = z.strictObject(issueShape);
export const gitHubCommitSchema = z.strictObject({
  sha: z.string().regex(/^[0-9a-f]{40,64}$/),
  title: titleSchema,
  url: gitHubUrlSchema,
  author: authorSchema,
  committedAt: dateTimeSchema.nullable(),
});

/**
 * What GitHub says about a project's repository (contract §7.10). A list is
 * null when GitHub does not give it: turned off in the repository, or not
 * allowed for the token.
 */
export const projectGitHubSchema = z.strictObject({
  repository: z.strictObject({ fullName: z.string().min(3), url: gitHubUrlSchema, isPrivate: z.boolean() }),
  pullRequests: listOf(gitHubPullRequestSchema).nullable(),
  issues: listOf(gitHubIssueSchema).nullable(),
  commits: listOf(gitHubCommitSchema).nullable(),
  fetchedAt: dateTimeSchema,
});

/** `{ data: ProjectGitHub }`: `GET /projects/:projectId/github`. */
export const projectGitHubResponseSchema = successResponseSchema(projectGitHubSchema);
