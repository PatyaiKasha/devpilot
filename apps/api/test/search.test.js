// GET /search (contract §8.9, G-14, G-21) against the `_test` database,
// through the real app with an injected actor: matching over the six types,
// archive and owner visibility, the type filter, ordering, pagination,
// excerpt limits and query validation.
import { errorResponseSchema, SEARCH_TYPES, searchResponseSchema } from '@devpilot/contracts';
import { createDbClient } from '@devpilot/database';
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';

import { createActor } from '../src/auth/actor.js';

import { createTestApp, TEST_DATABASE_URL } from './helpers.js';

// This file's own actors: no other test file sees their rows.
const OWNER = '5ea4c000-0000-4000-8000-000000000001';
const OTHER_OWNER = '5ea4c000-0000-4000-8000-000000000002';

const actorAdapter = (id) => ({ authenticate: async () => createActor(id) });

/** A distinct `updatedAt`: larger `minute` = more recent. */
const at = (minute) => new Date(Date.UTC(2026, 11, 10, 9, minute));
const ARCHIVED_AT = new Date('2026-12-01T10:00:00.000Z');

describe.skipIf(!TEST_DATABASE_URL)('Search API', () => {
  const db = TEST_DATABASE_URL ? createDbClient({ connectionString: TEST_DATABASE_URL }) : undefined;
  let app;

  const cleanUp = async () => {
    const owners = { ownerId: { in: [OWNER, OTHER_OWNER] } };
    await db.agentProfile.deleteMany({ where: owners });
    await db.aiModel.deleteMany({ where: owners });
    await db.aiProvider.deleteMany({ where: owners });
    await db.aiTool.deleteMany({ where: owners });
    await db.knowledgeDocument.deleteMany({ where: owners });
    await db.task.deleteMany({ where: owners });
    await db.project.deleteMany({ where: owners });
  };

  beforeEach(async () => {
    await cleanUp();
    app = await createTestApp({ authAdapter: actorAdapter(OWNER) });
  });
  afterEach(() => app?.close());
  afterAll(async () => {
    await cleanUp();
    await db?.$disconnect();
  });

  const searchUrl = (params) => `/api/v1/search?${new URLSearchParams(params)}`;

  async function search(params) {
    const response = await app.inject({ method: 'GET', url: searchUrl(params) });
    expect(response.statusCode, response.body).toBe(200);
    const body = response.json();
    expect(searchResponseSchema.safeParse(body).success, response.body).toBe(true);
    return body;
  }
  const idsOf = (body) => body.data.map((result) => result.id);

  const project = (data = {}) => db.project.create({ data: { ownerId: OWNER, name: 'Project', ...data } });
  const task = (data = {}) => db.task.create({ data: { ownerId: OWNER, title: 'Task', position: 1000, ...data } });
  const document = (data = {}) =>
    db.knowledgeDocument.create({ data: { ownerId: OWNER, title: 'Doc', category: 'notes', content: 'Body', ...data } });
  const tool = (data = {}) => db.aiTool.create({ data: { ownerId: OWNER, name: 'Tool', category: 'other', ...data } });
  const model = async (data = {}) => {
    const provider = await db.aiProvider.create({ data: { ownerId: data.ownerId ?? OWNER, name: 'Provider' } });
    return db.aiModel.create({ data: { ownerId: OWNER, providerId: provider.id, name: 'Model', ...data } });
  };
  const profile = (data = {}) =>
    db.agentProfile.create({
      data: { ownerId: OWNER, name: 'Profile', role: 'Role', instructions: 'Do the work.', ...data },
    });

  it('finds every type, with its title, excerpt, frontend url and updatedAt', async () => {
    const records = {
      projects: await project({ name: 'Orbit platform', description: 'Orbit planning', updatedAt: at(6) }),
      tasks: await task({ title: 'Orbit task', description: 'Fix the orbit', updatedAt: at(5) }),
      knowledge: await document({ title: 'Orbit notes', content: '# Orbit\n\nThe **orbit** plan.', updatedAt: at(4) }),
      'ai-tools': await tool({ name: 'Orbit tool', description: 'A tool', updatedAt: at(3) }),
      'ai-models': await model({ name: 'Orbit model', modelKey: 'orbit-1', updatedAt: at(2) }),
      'agent-profiles': await profile({ name: 'Orbit profile', description: 'Plans orbits', updatedAt: at(1) }),
    };
    const body = await search({ q: 'orbit' });

    expect(body.meta).toEqual({ page: 1, pageSize: 20, totalItems: 6, totalPages: 1 });
    // Ranks differ between the records (B and C fields match too): compare by type.
    const byType = (results) => results.toSorted((a, b) => SEARCH_TYPES.indexOf(a.type) - SEARCH_TYPES.indexOf(b.type));
    expect(byType(body.data)).toEqual([
      {
        type: 'projects',
        id: records.projects.id,
        title: 'Orbit platform',
        excerpt: 'Orbit planning',
        url: `/projects/${records.projects.id}`,
        updatedAt: at(6).toISOString(),
      },
      {
        type: 'tasks',
        id: records.tasks.id,
        title: 'Orbit task',
        excerpt: 'Fix the orbit',
        url: `/tasks?taskId=${records.tasks.id}`,
        updatedAt: at(5).toISOString(),
      },
      {
        type: 'knowledge',
        id: records.knowledge.id,
        title: 'Orbit notes',
        excerpt: 'Orbit The orbit plan.',
        url: `/knowledge/${records.knowledge.id}`,
        updatedAt: at(4).toISOString(),
      },
      {
        type: 'ai-tools',
        id: records['ai-tools'].id,
        title: 'Orbit tool',
        excerpt: 'A tool',
        url: `/tools?toolId=${records['ai-tools'].id}`,
        updatedAt: at(3).toISOString(),
      },
      {
        type: 'ai-models',
        id: records['ai-models'].id,
        title: 'Orbit model',
        excerpt: null,
        url: `/models?modelId=${records['ai-models'].id}`,
        updatedAt: at(2).toISOString(),
      },
      {
        type: 'agent-profiles',
        id: records['agent-profiles'].id,
        title: 'Orbit profile',
        excerpt: 'Plans orbits',
        url: `/agents/${records['agent-profiles'].id}`,
        updatedAt: at(1).toISOString(),
      },
    ]);
  });

  it('matches the searchable fields other than the title', async () => {
    const matches = [
      await project({ description: 'About nebula' }),
      await task({ description: 'nebula work' }),
      await document({ content: 'Deep in the text: nebula.' }),
      await tool({ description: 'Nebula helper' }),
      await model({ modelKey: 'nebula-2' }),
      await profile({ role: 'Nebula reviewer' }),
      await profile({ description: 'Nebula profile' }),
    ];
    // Fields that are not searchable.
    await project({ instructions: 'nebula' });
    await document({ tags: ['nebula'] });
    await model({ description: 'nebula', notes: 'nebula' });
    await tool({ notes: 'nebula' });

    expect(idsOf(await search({ q: 'nebula' })).sort()).toEqual(matches.map((record) => record.id).sort());
  });

  it('never matches or shows agent profile instructions', async () => {
    const withDescription = await profile({ description: 'Short public summary', instructions: 'Secret quasar rules' });
    expect((await search({ q: 'quasar' })).data).toEqual([]);

    await db.agentProfile.update({ where: { id: withDescription.id }, data: { name: 'Quasar profile' } });
    const [result] = (await search({ q: 'quasar' })).data;
    expect(result.excerpt).toBe('Short public summary');
    expect(JSON.stringify(result)).not.toContain('Secret');
  });

  it('leaves out archived projects, tasks and documents, and includes disabled tools, models and profiles', async () => {
    await project({ name: 'Comet archived', status: 'archived', archivedAt: ARCHIVED_AT });
    await task({ title: 'Comet archived', archivedAt: ARCHIVED_AT });
    await document({ title: 'Comet archived', archivedAt: ARCHIVED_AT });
    const disabled = [
      await tool({ name: 'Comet tool', isEnabled: false }),
      await model({ name: 'Comet model' }),
      await profile({ name: 'Comet profile', isEnabled: false }),
    ];
    // A task of an archived project is not archived itself: it is still listed by GET /tasks.
    const archivedProject = await project({ name: 'Old', status: 'archived', archivedAt: ARCHIVED_AT });
    const taskOfArchived = await task({ title: 'Comet task', projectId: archivedProject.id });

    expect(idsOf(await search({ q: 'comet' })).sort()).toEqual(
      [...disabled, taskOfArchived].map((record) => record.id).sort(),
    );
  });

  it('follows writes through the API: create, rename, archive and restore', async () => {
    const write = async (method, url, payload, status) => {
      const response = await app.inject({ method, url: `/api/v1${url}`, payload });
      expect(response.statusCode, response.body).toBe(status);
      return response.json().data;
    };
    const created = {
      projects: await write('POST', '/projects', { name: 'Nebula project' }, 201),
      tasks: await write('POST', '/tasks', { title: 'Nebula task' }, 201),
      knowledge: await write('POST', '/knowledge', { title: 'Nebula notes', category: 'notes', content: 'Body' }, 201),
    };
    const found = async (q, types) =>
      (await search(types ? { q, types } : { q })).data.map((result) => [result.type, result.id]).sort();
    const all = Object.entries(created)
      .map(([type, record]) => [type, record.id])
      .sort();

    expect(await found('nebula')).toEqual(all);

    // A rename is searchable at once, under the new title only.
    await write('PATCH', `/knowledge/${created.knowledge.id}`, { title: 'Quasar notes' }, 200);
    expect(await found('nebula')).toEqual(all.filter(([type]) => type !== 'knowledge'));
    const [renamed] = (await search({ q: 'quasar' })).data;
    expect(renamed).toMatchObject({ type: 'knowledge', id: created.knowledge.id, title: 'Quasar notes' });

    // Archived through the API: gone, also when its type is asked for.
    await write('POST', `/projects/${created.projects.id}/archive`, undefined, 200);
    await write('POST', `/tasks/${created.tasks.id}/archive`, undefined, 200);
    await write('POST', `/knowledge/${created.knowledge.id}/archive`, undefined, 200);
    expect(await found('nebula')).toEqual([]);
    expect(await found('quasar', 'knowledge')).toEqual([]);
    expect(await found('nebula', 'projects,tasks')).toEqual([]);

    // A restored project is found again.
    await write('POST', `/projects/${created.projects.id}/restore`, undefined, 200);
    expect(await found('nebula')).toEqual([['projects', created.projects.id]]);
  });

  it('no longer finds a task deleted through the API', async () => {
    const deleted = await task({ title: 'Comet report' });
    const kept = await task({ title: 'Comet plan' });
    expect(idsOf(await search({ q: 'comet' })).toSorted()).toEqual([deleted.id, kept.id].toSorted());

    const response = await app.inject({ method: 'DELETE', url: `/api/v1/tasks/${deleted.id}` });
    expect(response.statusCode, response.body).toBe(204);

    const body = await search({ q: 'comet' });
    expect(idsOf(body)).toEqual([kept.id]);
    expect(body.meta.totalItems).toBe(1);
  });

  it('shows only the actor’s records', async () => {
    const own = await project({ name: 'Pulsar' });
    await project({ ownerId: OTHER_OWNER, name: 'Pulsar' });
    await task({ ownerId: OTHER_OWNER, title: 'Pulsar' });
    await document({ ownerId: OTHER_OWNER, title: 'Pulsar' });
    await tool({ ownerId: OTHER_OWNER, name: 'Pulsar' });
    await model({ ownerId: OTHER_OWNER, name: 'Pulsar' });
    await profile({ ownerId: OTHER_OWNER, name: 'Pulsar' });

    expect(idsOf(await search({ q: 'pulsar' }))).toEqual([own.id]);
  });

  it('filters by types', async () => {
    const forProject = await project({ name: 'Zenith' });
    const forTask = await task({ title: 'Zenith' });
    await document({ title: 'Zenith' });
    const forModel = await model({ name: 'Zenith' });

    const body = await search({ q: 'zenith', types: ' tasks , ai-models,projects' });
    expect(idsOf(body).sort()).toEqual([forProject.id, forTask.id, forModel.id].sort());
    expect(body.meta.totalItems).toBe(3);
    expect(idsOf(await search({ q: 'zenith', types: 'agent-profiles' }))).toEqual([]);
  });

  it('matches whole words and word starts, case-insensitively, with every word of q', async () => {
    const devPilot = await project({ name: 'DevPilot workspace' });
    const cyrillic = await document({ title: 'Заметки', content: 'Рабочее ПРОСТРАНСТВО' });

    expect(idsOf(await search({ q: 'DEVPI' }))).toEqual([devPilot.id]);
    expect(idsOf(await search({ q: 'work devpilot' }))).toEqual([devPilot.id]);
    expect(idsOf(await search({ q: 'devpilot missing' }))).toEqual([]);
    expect(idsOf(await search({ q: 'pilot' }))).toEqual([]);
    expect(idsOf(await search({ q: 'простран' }))).toEqual([cyrillic.id]);
  });

  it('treats tsquery operators and quotes in q as text', async () => {
    const quoted = await task({ title: "O'Brien's list" });
    const withUrl = await document({ title: 'Links', content: 'See example.com/a:b for details.' });
    for (const q of ["o'brien", "o'brien's", '!! & | <-> :* (', 'back\\slash', "'' \\'", 'example.com/a:b']) {
      const response = await app.inject({ method: 'GET', url: searchUrl({ q }) });
      expect(response.statusCode, `${q}: ${response.body}`).toBe(200);
    }
    expect(idsOf(await search({ q: "o'brien" }))).toEqual([quoted.id]);
    expect(idsOf(await search({ q: 'example.com/a:b' }))).toEqual([withUrl.id]);
    expect((await search({ q: '!! & |' })).data).toEqual([]);
  });

  it('orders by relevance, then updatedAt descending (G-14)', async () => {
    // Title matches outrank body matches whatever their age.
    const bodyNewest = await document({ title: 'Release notes', content: 'Mentions galaxy once.', updatedAt: at(9) });
    const titleOld = await task({ title: 'Galaxy map', updatedAt: at(1) });
    const titleNew = await project({ name: 'Galaxy hub', updatedAt: at(5) });
    const titleMiddle = await tool({ name: 'Galaxy tool', updatedAt: at(3) });

    expect(idsOf(await search({ q: 'galaxy' }))).toEqual([titleNew.id, titleMiddle.id, titleOld.id, bodyNewest.id]);
  });

  it('paginates with stable pages and correct meta', async () => {
    const created = [];
    for (let minute = 1; minute <= 5; minute += 1) created.push(await task({ title: 'Meteor', updatedAt: at(minute) }));
    const newestFirst = created.reverse().map((record) => record.id);

    const first = await search({ q: 'meteor', pageSize: '2' });
    const second = await search({ q: 'meteor', pageSize: '2', page: '2' });
    const third = await search({ q: 'meteor', pageSize: '2', page: '3' });
    expect(first.meta).toEqual({ page: 1, pageSize: 2, totalItems: 5, totalPages: 3 });
    expect([...idsOf(first), ...idsOf(second), ...idsOf(third)]).toEqual(newestFirst);

    const beyond = await search({ q: 'meteor', pageSize: '2', page: '4' });
    expect(beyond).toEqual({ data: [], meta: { page: 4, pageSize: 2, totalItems: 5, totalPages: 3 } });
  });

  it('returns an empty page when nothing matches', async () => {
    expect(await search({ q: 'nothing here' })).toEqual({
      data: [],
      meta: { page: 1, pageSize: 20, totalItems: 0, totalPages: 0 },
    });
  });

  it('keeps excerpts to 200 characters of plain text, never a whole long document', async () => {
    const longContent = `## Heading\n\n${'Asteroid belt [link](https://example.com) `code` *em*. '.repeat(500)}`;
    await document({ title: 'Asteroid guide', content: longContent });
    await project({ name: 'Asteroid project', description: 'word '.repeat(100) });
    await profile({ name: 'Asteroid profile', description: '   ', instructions: 'Never shown.' });

    const results = Object.fromEntries((await search({ q: 'asteroid' })).data.map((result) => [result.type, result]));
    const knowledgeExcerpt = results.knowledge.excerpt;
    expect(knowledgeExcerpt.length).toBeLessThanOrEqual(200);
    expect(knowledgeExcerpt).toMatch(/^Heading Asteroid belt link code em\. Asteroid belt/);
    expect(knowledgeExcerpt).toMatch(/…$/);
    expect(knowledgeExcerpt).not.toMatch(/[#*`[\]()]|https:/);

    expect(results.projects.excerpt.length).toBeLessThanOrEqual(200);
    expect(results.projects.excerpt).toMatch(/^word word .*word…$/);
    expect(results['agent-profiles'].excerpt).toBeNull();
  });

  describe('validation', () => {
    it.each([
      ['no q', {}],
      ['a one-character q', { q: 'a' }],
      ['a q that is one character after trimming', { q: '  a  ' }],
      ['a q over 200 characters', { q: 'x'.repeat(201) }],
      ['an unknown type', { q: 'orbit', types: 'projects,users' }],
      ['an empty types', { q: 'orbit', types: '' }],
      ['an empty type in the list', { q: 'orbit', types: 'projects,,tasks' }],
      ['a repeated type', { q: 'orbit', types: 'tasks, tasks' }],
      ['a singular type', { q: 'orbit', types: 'project' }],
      ['sortBy (the order is fixed, G-14)', { q: 'orbit', sortBy: 'updatedAt' }],
      ['an unknown parameter', { q: 'orbit', includeArchived: 'true' }],
      ['page 0', { q: 'orbit', page: '0' }],
      ['pageSize over the limit', { q: 'orbit', pageSize: '101' }],
    ])('rejects %s with 400 VALIDATION_ERROR', async (_label, params) => {
      const response = await app.inject({ method: 'GET', url: searchUrl(params) });
      expect(response.statusCode, response.body).toBe(400);
      const body = response.json();
      expect(errorResponseSchema.safeParse(body).success).toBe(true);
      expect(body.error.code).toBe('VALIDATION_ERROR');
    });

    it('rejects a repeated types parameter', async () => {
      const response = await app.inject({ method: 'GET', url: '/api/v1/search?q=orbit&types=tasks&types=projects' });
      expect(response.statusCode).toBe(400);
    });

    it('accepts a q of 2 and of 200 characters and every type', async () => {
      await search({ q: 'ab' });
      await search({ q: 'x'.repeat(200) });
      await search({ q: 'orbit', types: SEARCH_TYPES.join(',') });
    });
  });

  it('answers 401 UNAUTHORIZED without an actor', async () => {
    const anonymous = await createTestApp({ authAdapter: { authenticate: async () => null } });
    try {
      const response = await anonymous.inject({ method: 'GET', url: searchUrl({ q: 'orbit' }) });
      expect(response.statusCode).toBe(401);
      expect(response.json().error.code).toBe('UNAUTHORIZED');
    } finally {
      await anonymous.close();
    }
  });
});
