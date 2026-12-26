// GET /tasks/jira-import (contract §8.2) through the real app and the `_test`
// database, with a fake Jira behind the real client. All data is invented.
import { errorResponseSchema, jiraImportResponseSchema } from '@devpilot/contracts';
import { createDbClient } from '@devpilot/database';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createActor } from '../src/auth/actor.js';
import { createJiraClient } from '../src/modules/jira/jira.client.js';

import { createTestApp, TEST_DATABASE_URL } from './helpers.js';

// This file's own actors: no other test file sees their rows.
const OWNER = '9f0e0000-0000-4000-8000-000000000205';
const OTHER_OWNER = '9f0e0000-0000-4000-8000-000000000206';
const SITE = 'https://example.atlassian.net';
const SETTINGS = { site: SITE, cloudId: '11111111-2222-4333-8444-555555555555', email: 'owner@example.org', token: 'ATATTinvented=0A1B' };
const BASIC = Buffer.from(`${SETTINGS.email}:${SETTINGS.token}`).toString('base64');

const ISSUE = {
  id: '10001',
  key: 'ABC-123',
  self: 'https://example.org/not-used',
  fields: {
    summary: ' Add a panel ',
    description: { type: 'doc', version: 1, content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Show items.' }] }] },
    priority: { id: '2', name: 'High', self: 'https://example.org/x' },
    duedate: '2026-12-31',
    labels: ['backend'],
  },
};
const withFields = (fields) => ({ ...ISSUE, fields: { ...ISSUE.fields, ...fields } });

describe.skipIf(!TEST_DATABASE_URL)('GET /tasks/jira-import', () => {
  const db = TEST_DATABASE_URL ? createDbClient({ connectionString: TEST_DATABASE_URL }) : undefined;
  let app;
  let fetch;
  let logs;

  const cleanUp = () => db.task.deleteMany({ where: { ownerId: { in: [OWNER, OTHER_OWNER] } } });
  const read = (issue) => app.inject({ method: 'GET', url: '/api/v1/tasks/jira-import', query: issue === undefined ? {} : { issue } });

  async function start(settings = SETTINGS, options = {}) {
    await app?.close();
    app = await createTestApp({
      authAdapter: { authenticate: async () => createActor(OWNER) },
      jiraClient: createJiraClient(settings, { fetch, ...options }),
      logger: { level: 'trace', stream: { write: (line) => logs.push(line) } },
    });
  }

  beforeEach(async () => {
    await cleanUp();
    logs = [];
    fetch = vi.fn(async () => Response.json(ISSUE));
    await start();
  });
  afterEach(async () => {
    await app?.close();
    app = undefined;
  });
  afterAll(async () => {
    await cleanUp();
    await db?.$disconnect();
  });

  function expectError(response, statusCode, code) {
    expect(response.statusCode, response.body).toBe(statusCode);
    const { error } = errorResponseSchema.parse(response.json());
    expect(error.code).toBe(code);
    // The token appears nowhere, in no form (issue #205).
    for (const secret of [SETTINGS.token, BASIC, SETTINGS.email]) expect(response.body + logs.join('')).not.toContain(secret);
    return error;
  }

  async function expectData(issue) {
    const response = await read(issue);
    expect(response.statusCode, response.body).toBe(200);
    return jiraImportResponseSchema.parse(response.json()).data;
  }

  it.each(['ABC-123', `${SITE}/browse/ABC-123`])('reads %s for the form and stores nothing', async (issue) => {
    expect(await expectData(issue)).toEqual({
      task: {
        title: 'Add a panel',
        description: 'Show items.',
        priority: 'high',
        dueDate: '2026-12-31',
        labels: ['backend'],
        jiraUrl: `${SITE}/browse/ABC-123`,
      },
      notes: [],
      existingTask: null,
    });
    expect(await db.task.count({ where: { ownerId: OWNER } })).toBe(0);

    expect(fetch).toHaveBeenCalledTimes(1);
    const [url, init] = fetch.mock.calls[0];
    expect(url).toBe(
      `https://api.atlassian.com/ex/jira/${SETTINGS.cloudId}/rest/api/3/issue/ABC-123?fields=summary%2Cdescription%2Cpriority%2Cduedate%2Clabels`,
    );
    expect(init.method ?? 'GET').toBe('GET');
    expect(init.redirect).toBe('manual');
    expect(init.headers.Authorization).toBe(`Basic ${BASIC}`);
    expect(logs.join('')).not.toContain(SETTINGS.token);
  });

  it('uses the current key of a moved issue', async () => {
    fetch.mockImplementation(async () => Response.json({ ...ISSUE, key: 'NEW-7' }));
    expect((await expectData('ABC-123')).task.jiraUrl).toBe(`${SITE}/browse/NEW-7`);
  });

  it('names the task that was already imported: own and not archived only', async () => {
    const jiraUrl = `${SITE}/browse/ABC-123`;
    const create = (data) => db.task.create({ data: { ownerId: OWNER, title: 'T', position: 1, jiraUrl, ...data } });
    await create({ ownerId: OTHER_OWNER });
    await create({ archivedAt: new Date() });
    await create({ jiraUrl: `${SITE}/browse/ABC-1234` });
    expect((await expectData('ABC-123')).existingTask).toBeNull();

    // Saved through the API, as the form does.
    const saved = await app.inject({ method: 'POST', url: '/api/v1/tasks', payload: { title: 'Mine', jiraUrl } });
    expect(saved.statusCode, saved.body).toBe(201);
    expect(saved.json().data.jiraUrl).toBe(jiraUrl);
    expect((await expectData('ABC-123')).existingTask).toEqual({ id: saved.json().data.id, title: 'Mine' });
  });

  it.each(['https://other.atlassian.net/browse/ABC-1', 'https://example.org/browse/ABC-1', 'nonsense', 'ABC-1/../../myself'])(
    'refuses %s and asks nobody',
    async (issue) => {
      expectError(await read(issue), 422, 'INVALID_JIRA_ISSUE');
      expect(fetch).not.toHaveBeenCalled();
    },
  );

  it('needs an issue', async () => {
    expectError(await read(), 400, 'VALIDATION_ERROR');
    expectError(await read('  '), 400, 'VALIDATION_ERROR');
  });

  it('names the missing settings, and the other task endpoints keep working', async () => {
    await start({ ...SETTINGS, cloudId: null, token: null });
    const error = expectError(await read('ABC-1'), 422, 'JIRA_NOT_CONFIGURED');
    expect(error.details.map(({ field }) => field)).toEqual(['DEVPILOT_JIRA_CLOUD_ID', 'DEVPILOT_JIRA_TOKEN']);
    expect(fetch).not.toHaveBeenCalled();
    expect((await app.inject({ method: 'GET', url: '/api/v1/tasks' })).statusCode).toBe(200);
  });

  it.each([
    [404, 404, 'JIRA_ISSUE_NOT_FOUND'],
    [401, 502, 'JIRA_ACCESS_REFUSED'],
    [403, 502, 'JIRA_ACCESS_REFUSED'],
    [429, 503, 'JIRA_RATE_LIMITED'],
    [500, 502, 'JIRA_UNAVAILABLE'],
  ])('Jira %i → %i %s', async (status, expected, code) => {
    fetch.mockImplementation(async () => Response.json({ errorMessages: ['no'] }, { status }));
    expectError(await read('ABC-1'), expected, code);
  });

  it.each([
    ['another shape', () => Response.json({ hello: 'world' })],
    ['a key that is not one', () => Response.json({ ...ISSUE, key: '../x' })],
    ['a description in the old format', () => Response.json(withFields({ description: 'h1. text' }))],
    ['a date that is not one', () => Response.json(withFields({ duedate: 'tomorrow' }))],
    ['no JSON', () => new Response('<html>')],
    ['a network failure', () => Promise.reject(new TypeError('fetch failed'))],
    ['an answer that is too large', () => new Response(JSON.stringify(ISSUE) + ' '.repeat(2 * 1024 * 1024))],
  ])('reports %s as unavailable', async (_case, answer) => {
    fetch.mockImplementation(async () => answer());
    expectError(await read('ABC-1'), 502, 'JIRA_UNAVAILABLE');
  });

  it('does not follow a redirect', async () => {
    fetch.mockImplementation(async () => new Response(null, { status: 302, headers: { location: 'https://example.org/steal' } }));
    expectError(await read('ABC-1'), 502, 'JIRA_UNAVAILABLE');
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('gives up after the time limit', async () => {
    const gaveUp = vi.fn();
    fetch.mockImplementation(
      (_url, { signal }) =>
        new Promise((_resolve, reject) => {
          signal.addEventListener('abort', () => {
            gaveUp(signal.reason.name);
            reject(signal.reason);
          });
        }),
    );
    await start(SETTINGS, { timeoutMs: 20 });
    expectError(await read('ABC-1'), 502, 'JIRA_UNAVAILABLE');
    expect(gaveUp).toHaveBeenCalledWith('TimeoutError');
  });
});
