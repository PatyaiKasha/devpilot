import { describe, expect, it } from 'vitest';

import { parseGitHubRepositoryUrl, PROJECT_GITHUB_LIMITS, projectGitHubResponseSchema } from '../src/index.js';

const URL_ROOT = 'https://github.com/example/app';
const issue = { number: 1, title: 'A bug', url: `${URL_ROOT}/issues/1`, author: 'octocat', updatedAt: '2026-12-24T10:00:00Z' };
const commit = { sha: 'a'.repeat(40), title: 'Fix', url: `${URL_ROOT}/commit/${'a'.repeat(40)}`, author: null, committedAt: null };
const data = {
  repository: { fullName: 'example/app', url: URL_ROOT, isPrivate: false },
  pullRequests: { items: [{ ...issue, isDraft: true }], hasMore: false },
  issues: { items: [issue], hasMore: true },
  commits: { items: [commit], hasMore: false },
  fetchedAt: '2026-12-24T10:05:00.000Z',
};
const ok = (value) => projectGitHubResponseSchema.safeParse({ data: value }).success;

describe('parseGitHubRepositoryUrl (contract §7.10)', () => {
  it.each([
    ['https://github.com/example/app', 'app'],
    ['http://www.github.com/example/app/', 'app'],
    ['https://GitHub.com/example/app.git', 'app'],
    ['https://github.com/example/my.app_2/tree/main?tab=readme#top', 'my.app_2'],
  ])('%s', (url, name) => {
    expect(parseGitHubRepositoryUrl(url)).toEqual({ owner: 'example', name });
  });

  it.each([
    [null],
    [''],
    ['not a url'],
    ['https://github.com'],
    ['https://github.com/example'],
    ['https://github.com/example/.git'],
    ['https://github.com/example/%2e%2e%2fuser'],
    ['https://github.com/exa mple/app'],
    ['https://github.com:8443/example/app'],
    ['https://github.com.example.org/example/app'],
    ['https://gist.github.com/example/app'],
    ['https://example.org/github.com/app'],
    ['https://github.com@example.org/example/app'],
    ['ftp://github.com/example/app'],
  ])('refuses %s', (url) => {
    expect(parseGitHubRepositoryUrl(url)).toBeNull();
  });
});

describe('GitHub data of a project (contract §7.10)', () => {
  it('accepts full data, empty lists and lists that GitHub does not give', () => {
    expect(ok(data)).toBe(true);
    expect(ok({ ...data, issues: { items: [], hasMore: false } })).toBe(true);
    expect(ok({ ...data, pullRequests: null, issues: null, commits: null })).toBe(true);
  });

  it.each([
    ['a link to another site', { issues: { items: [{ ...issue, url: 'https://example.org/1' }], hasMore: false } }],
    ['a link to a similar host', { issues: { items: [{ ...issue, url: 'https://github.com.example.org/1' }], hasMore: false } }],
    ['a script as a link', { issues: { items: [{ ...issue, url: 'javascript:alert(1)' }], hasMore: false } }],
    ['too many entries', { issues: { items: Array.from({ length: PROJECT_GITHUB_LIMITS.ITEMS_MAX + 1 }, () => issue), hasMore: true } }],
    ['a title that is too long', { issues: { items: [{ ...issue, title: 'x'.repeat(301) }], hasMore: false } }],
    ['an unknown field', { token: 'x' }],
  ])('rejects %s', (_case, overrides) => {
    expect(ok({ ...data, ...overrides })).toBe(false);
  });
});
