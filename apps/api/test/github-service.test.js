// The GitHub data of a project (contract §7.10): mapping, limits and the
// short cache, with a fake client and no database.
import { projectGitHubSchema } from '@devpilot/contracts';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { gitHubUnavailable } from '../src/modules/github/github.errors.js';
import { CACHE_MS, createGitHubService } from '../src/modules/github/github.service.js';

const ACTOR = { id: '00000000-0000-4000-8000-0000000000a1' };
const PROJECT_ID = '00000000-0000-4000-8000-0000000000b1';
const DATE = '2026-12-24T10:00:00Z';
const issues = (count) => Array.from({ length: count }, (_, index) => ({ number: index + 1, title: 'T', author: null, updatedAt: DATE }));

let time;
let client;
let projects;
let service;

beforeEach(() => {
  time = Date.parse('2026-12-24T12:00:00.000Z');
  client = {
    getRepository: vi.fn(async () => ({ fullName: 'example/renamed', isPrivate: true })),
    listPullRequests: vi.fn(async () => issues(1).map((item) => ({ ...item, isDraft: false }))),
    listIssues: vi.fn(async () => ({ items: issues(2), complete: true })),
    listCommits: vi.fn(async () => [{ sha: 'c'.repeat(40), title: 'x'.repeat(400), author: 'a'.repeat(200), committedAt: DATE }]),
  };
  projects = { findById: vi.fn(async () => ({ repositoryUrl: 'https://github.com/example/app' })) };
  service = createGitHubService({ projects, client, now: () => time });
});

const get = () => service.getProjectGitHub(ACTOR, PROJECT_ID);

describe('GitHub service', () => {
  it('uses the current name of the repository and builds the links itself', async () => {
    const data = await get();
    expect(projectGitHubSchema.safeParse(data).error).toBeUndefined();
    expect(client.getRepository).toHaveBeenCalledWith({ owner: 'example', name: 'app' });
    expect(client.listIssues).toHaveBeenCalledWith('example/renamed');
    expect(data.repository).toEqual({ fullName: 'example/renamed', url: 'https://github.com/example/renamed', isPrivate: true });
    expect(data.pullRequests.items[0].url).toBe('https://github.com/example/renamed/pull/1');
    expect(data.issues.items[1].url).toBe('https://github.com/example/renamed/issues/2');
    expect(data.commits.items[0].url).toBe(`https://github.com/example/renamed/commit/${'c'.repeat(40)}`);
    expect(data.fetchedAt).toBe('2026-12-24T12:00:00.000Z');
  });

  it('cuts long text', async () => {
    const [commit] = (await get()).commits.items;
    expect(commit.title).toBe(`${'x'.repeat(299)}…`);
    expect(commit.author).toHaveLength(100);
  });

  it('lists five entries and says when there are more', async () => {
    client.listIssues.mockResolvedValue({ items: issues(6), complete: true });
    const { issues: list } = await get();
    expect(list.items).toHaveLength(5);
    expect(list.hasMore).toBe(true);
  });

  it('says that there may be more issues on the next page of GitHub', async () => {
    client.listIssues.mockResolvedValue({ items: [], complete: false });
    expect((await get()).issues).toEqual({ items: [], hasMore: true });
  });

  it('keeps a list that GitHub does not give apart from an empty one', async () => {
    client.listIssues.mockResolvedValue(null);
    client.listCommits.mockResolvedValue([]);
    const data = await get();
    expect(data.issues).toBeNull();
    expect(data.commits).toEqual({ items: [], hasMore: false });
  });

  it('asks GitHub once a minute, also for requests at the same time', async () => {
    const [first, second] = await Promise.all([get(), get()]);
    expect(second).toBe(first);
    time += CACHE_MS - 1;
    await get();
    expect(client.getRepository).toHaveBeenCalledTimes(1);
    time += 1;
    await get();
    expect(client.getRepository).toHaveBeenCalledTimes(2);
  });

  it('does not keep a failure', async () => {
    client.listIssues.mockRejectedValueOnce(gitHubUnavailable());
    await expect(get()).rejects.toMatchObject({ code: 'GITHUB_UNAVAILABLE' });
    expect((await get()).issues.items).toHaveLength(2);
  });

  it('asks nothing for a project without a GitHub address or an unknown project', async () => {
    projects.findById.mockResolvedValue({ repositoryUrl: 'https://example.org/example/app' });
    await expect(get()).rejects.toMatchObject({ code: 'GITHUB_REPOSITORY_REQUIRED' });
    projects.findById.mockResolvedValue(null);
    await expect(get()).rejects.toMatchObject({ code: 'RESOURCE_NOT_FOUND' });
    await expect(service.getProjectGitHub(ACTOR, 'not-a-uuid')).rejects.toMatchObject({ code: 'RESOURCE_NOT_FOUND' });
    expect(client.getRepository).not.toHaveBeenCalled();
  });
});
