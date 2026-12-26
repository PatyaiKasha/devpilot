// The GitHub client (ADR-006) against a fake `fetch`: no test calls GitHub.
import { describe, expect, it, vi } from 'vitest';

import { createGitHubClient } from '../src/modules/github/github.client.js';

const TOKEN = 'invented_token_value';
const DATE = '2026-12-24T10:00:00Z';
const REFERENCE = { owner: 'example', name: 'app' };
const repository = { id: 1, full_name: 'example/app', private: false };
const issue = (number, extra = {}) => ({ number, title: `Issue ${number}`, user: { login: 'octocat' }, updated_at: DATE, body: 'text', ...extra });

const json = (body, init) => Response.json(body, init);

function setup(answer, options = {}) {
  const fetch = vi.fn(async (url, init) => answer(url, init));
  return { fetch, client: createGitHubClient({ fetch, token: TOKEN, ...options }) };
}

async function failure(promise) {
  return promise.then(
    () => expect.unreachable('expected an error'),
    (error) => error,
  );
}

describe('GitHub client', () => {
  it('asks api.github.com with the token, and without one sends no Authorization', async () => {
    const { client, fetch } = setup(() => json(repository));
    expect(await client.getRepository(REFERENCE)).toEqual({ fullName: 'example/app', isPrivate: false });
    const [url, init] = fetch.mock.calls[0];
    expect(url).toBe('https://api.github.com/repos/example/app');
    expect(init.headers.Authorization).toBe(`Bearer ${TOKEN}`);
    expect(init.method ?? 'GET').toBe('GET');

    const anonymous = setup(() => json(repository), { token: null });
    await anonymous.client.getRepository(REFERENCE);
    expect(anonymous.fetch.mock.calls[0][1].headers).not.toHaveProperty('Authorization');
  });

  it('follows the redirect of a renamed repository', async () => {
    const { client, fetch } = setup((url) =>
      url.endsWith('/repositories/1')
        ? json({ ...repository, full_name: 'example/renamed' })
        : new Response(null, { status: 301, headers: { location: 'https://api.github.com/repositories/1' } }),
    );
    expect((await client.getRepository(REFERENCE)).fullName).toBe('example/renamed');
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it.each(['https://example.org/steal', 'http://api.github.com/x', '//example.org/x'])(
    'never follows a redirect to %s',
    async (location) => {
      const { client, fetch } = setup(() => new Response(null, { status: 302, headers: { location } }));
      expect((await failure(client.getRepository(REFERENCE))).code).toBe('GITHUB_UNAVAILABLE');
      expect(fetch).toHaveBeenCalledTimes(1);
    },
  );

  it('stops an endless redirect', async () => {
    const { client, fetch } = setup(() => new Response(null, { status: 301, headers: { location: '/repos/example/app' } }));
    expect((await failure(client.getRepository(REFERENCE))).code).toBe('GITHUB_UNAVAILABLE');
    expect(fetch).toHaveBeenCalledTimes(4);
  });

  it.each([
    ['a missing repository', 404, {}, 'GITHUB_REPOSITORY_NOT_FOUND'],
    ['a refused token', 401, {}, 'GITHUB_ACCESS_REFUSED'],
    ['a forbidden repository', 403, { 'x-ratelimit-remaining': '10' }, 'GITHUB_ACCESS_REFUSED'],
    ['the used-up limit', 403, { 'x-ratelimit-remaining': '0' }, 'GITHUB_RATE_LIMITED'],
    ['the secondary limit', 403, { 'retry-after': '60' }, 'GITHUB_RATE_LIMITED'],
    ['too many requests', 429, {}, 'GITHUB_RATE_LIMITED'],
    ['an outage', 503, {}, 'GITHUB_UNAVAILABLE'],
  ])('explains %s', async (_case, status, headers, code) => {
    const { client } = setup(() => json({ message: 'no' }, { status, headers }));
    const error = await failure(client.getRepository(REFERENCE));
    expect(error.code).toBe(code);
    expect(`${error.stack} ${error.cause?.stack}`).not.toContain(TOKEN);
  });

  it.each([
    ['another shape', () => json({ hello: 'world' })],
    ['a name that is not a repository', () => json({ ...repository, full_name: '../../user' })],
    ['no JSON', () => new Response('<html>')],
    ['a network failure', () => Promise.reject(new TypeError('fetch failed'))],
    ['an answer that is too large', () => new Response(JSON.stringify(repository) + ' '.repeat(10 * 1024 * 1024))],
  ])('reports %s as unavailable', async (_case, answer) => {
    const { client } = setup(answer);
    expect((await failure(client.getRepository(REFERENCE))).code).toBe('GITHUB_UNAVAILABLE');
  });

  it('gives up after the time limit', async () => {
    const { client } = setup(
      (_url, { signal }) => new Promise((_resolve, reject) => signal.addEventListener('abort', () => reject(signal.reason))),
      { timeoutMs: 20 },
    );
    expect((await failure(client.getRepository(REFERENCE))).code).toBe('GITHUB_UNAVAILABLE');
  });

  it('lists open pull requests', async () => {
    const { client, fetch } = setup(() => json([issue(7, { draft: true }), issue(8, { user: null })]));
    expect(await client.listPullRequests('example/app', 6)).toEqual([
      { number: 7, title: 'Issue 7', author: 'octocat', updatedAt: DATE, isDraft: true },
      { number: 8, title: 'Issue 8', author: null, updatedAt: DATE, isDraft: false },
    ]);
    expect(fetch.mock.calls[0][0]).toBe(
      'https://api.github.com/repos/example/app/pulls?state=open&sort=updated&direction=desc&per_page=6',
    );
  });

  it('leaves pull requests out of the issues and says whether there may be more', async () => {
    const some = setup(() => json([issue(1), issue(2, { pull_request: { url: 'x' } })]));
    const list = await some.client.listIssues('example/app');
    expect(list.items.map(({ number }) => number)).toEqual([1]);
    expect(list.complete).toBe(true);

    const full = setup(() => json(Array.from({ length: 100 }, (_, index) => issue(index + 1, { pull_request: {} }))));
    expect(await full.client.listIssues('example/app')).toEqual({ items: [], complete: false });
  });

  it('lists commits by the first line of the message', async () => {
    const sha = 'b'.repeat(40);
    const entry = (extra) => ({
      sha,
      author: { login: 'octocat' },
      commit: { message: 'feat: panel\n\nDetails', author: { name: 'Mona', email: 'mona@example.org' }, committer: { date: DATE } },
      ...extra,
    });
    const { client } = setup(() => json([entry(), entry({ author: null }), entry({ author: {} })]));
    const commits = await client.listCommits('example/app', 6);
    expect(commits[0]).toEqual({ sha, title: 'feat: panel', author: 'octocat', committedAt: DATE });
    expect(commits.map(({ author }) => author)).toEqual(['octocat', 'Mona', 'Mona']);
  });

  it.each([403, 404, 410])('gives null for a list that answers %i', async (status) => {
    const { client } = setup(() => json({}, { status }));
    expect(await client.listPullRequests('example/app', 6)).toBeNull();
    expect(await client.listIssues('example/app')).toBeNull();
    expect(await client.listCommits('example/app', 6)).toBeNull();
  });

  it('knows an empty repository, and does not hide the used-up limit behind null', async () => {
    const empty = setup(() => json({}, { status: 409 }));
    expect(await empty.client.listCommits('example/app', 6)).toEqual([]);
    const limited = setup(() => json({}, { status: 403, headers: { 'x-ratelimit-remaining': '0' } }));
    expect((await failure(limited.client.listIssues('example/app'))).code).toBe('GITHUB_RATE_LIMITED');
  });
});
