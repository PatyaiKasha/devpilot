// GET /projects/:projectId/github (contract §8.1) through the real app and the
// `_test` database, with a fake GitHub behind the real client.
import { errorResponseSchema, projectGitHubResponseSchema } from '@devpilot/contracts';
import { createDbClient } from '@devpilot/database';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createActor } from '../src/auth/actor.js';
import { createGitHubClient } from '../src/modules/github/github.client.js';

import { createTestApp, TEST_DATABASE_URL } from './helpers.js';

// This file's own actors: no other test file sees their rows.
const OWNER = '9f0e0000-0000-4000-8000-000000000207';
const OTHER_OWNER = '9f0e0000-0000-4000-8000-000000000208';
const TOKEN = 'invented_token_value';

describe.skipIf(!TEST_DATABASE_URL)('GitHub data of a project', () => {
  const db = TEST_DATABASE_URL ? createDbClient({ connectionString: TEST_DATABASE_URL }) : undefined;
  let app;
  let fetch;
  let logs;

  const cleanUp = () => db.project.deleteMany({ where: { ownerId: { in: [OWNER, OTHER_OWNER] } } });
  const createProject = (data = {}) =>
    db.project.create({ data: { ownerId: OWNER, name: 'P', repositoryUrl: 'https://github.com/example/app', ...data } });
  const get = (id) => app.inject({ method: 'GET', url: `/api/v1/projects/${id}/github` });

  beforeEach(async () => {
    await cleanUp();
    logs = [];
    fetch = vi.fn(async (url) => Response.json(url.endsWith('/repos/example/app') ? { full_name: 'example/app', private: false } : []));
    app = await createTestApp({
      authAdapter: { authenticate: async () => createActor(OWNER) },
      gitHubClient: createGitHubClient({ token: TOKEN, fetch }),
      logger: { level: 'trace', stream: { write: (line) => logs.push(line) } },
    });
  });
  afterEach(() => app?.close());
  afterAll(async () => {
    await cleanUp();
    await db?.$disconnect();
  });

  function expectError(response, statusCode, code) {
    expect(response.statusCode, response.body).toBe(statusCode);
    expect(errorResponseSchema.parse(response.json()).error.code).toBe(code);
  }

  it('answers with the data, also for an archived project', async () => {
    const { id } = await createProject({ status: 'archived', archivedAt: new Date() });
    const response = await get(id);
    expect(response.statusCode, response.body).toBe(200);
    const { data } = projectGitHubResponseSchema.parse(response.json());
    expect(data.repository.fullName).toBe('example/app');
    expect(fetch).toHaveBeenCalledTimes(4);
  });

  it('answers 404 for unknown, malformed and foreign projects', async () => {
    const foreign = await createProject({ ownerId: OTHER_OWNER });
    for (const id of [foreign.id, '9f0e0000-0000-4000-8000-0000000000ff', 'not-a-uuid']) {
      expectError(await get(id), 404, 'RESOURCE_NOT_FOUND');
    }
    expect(fetch).not.toHaveBeenCalled();
  });

  it.each([null, 'https://example.org/example/app'])('answers 422 for the address %s and asks nobody', async (repositoryUrl) => {
    const { id } = await createProject({ repositoryUrl });
    expectError(await get(id), 422, 'GITHUB_REPOSITORY_REQUIRED');
    expect(fetch).not.toHaveBeenCalled();
  });

  it.each([
    [404, 404, 'GITHUB_REPOSITORY_NOT_FOUND'],
    [401, 502, 'GITHUB_ACCESS_REFUSED'],
    [429, 503, 'GITHUB_RATE_LIMITED'],
    [500, 502, 'GITHUB_UNAVAILABLE'],
  ])('GitHub %i → %i %s, without the token in the answer or the log', async (status, expected, code) => {
    fetch.mockImplementation(async () => Response.json({ message: 'no' }, { status }));
    const { id } = await createProject();
    const response = await get(id);
    expectError(response, expected, code);
    expect(logs.length).toBeGreaterThan(0);
    expect(response.body + logs.join('')).not.toContain(TOKEN);
  });
});
