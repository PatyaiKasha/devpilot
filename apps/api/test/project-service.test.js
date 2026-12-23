// Unit tests of the Projects service (architecture §6.1) with an in-memory
// repository: lifecycle rules, error codes and DTO mapping, no database.
import { describe, expect, it, vi } from 'vitest';

import { ApiError } from '../src/common/errors/api-error.js';
import { createProjectService } from '../src/modules/projects/project.service.js';

const ACTOR = { id: '00000000-0000-4000-8000-0000000000a1' };
const PROJECT_ID = '00000000-0000-4000-8000-0000000000b1';
const NOW = new Date('2026-12-16T12:00:00.000Z');

function record(overrides = {}) {
  return {
    id: PROJECT_ID,
    ownerId: ACTOR.id,
    name: 'DevPilot',
    description: null,
    status: 'active',
    techStack: ['Node.js'],
    repositoryUrl: null,
    localPath: null,
    instructions: null,
    createdAt: new Date('2026-12-01T10:00:00.000Z'),
    updatedAt: new Date('2026-12-02T10:00:00.000Z'),
    archivedAt: null,
    ...overrides,
  };
}

/**
 * A repository over one stored record (or none). `updateWhereStatus` applies
 * the write only while the status matches, like the real conditional update.
 */
function fakeRepository(stored = record()) {
  let current = stored;
  return {
    list: vi.fn(async () => ({ items: current ? [current] : [], totalItems: current ? 1 : 0 })),
    findById: vi.fn(async (ownerId, id) => (current && current.ownerId === ownerId && current.id === id ? current : null)),
    create: vi.fn(async (ownerId, data) => record({ ...data, ownerId, status: 'active', archivedAt: null })),
    updateWhereStatus: vi.fn(async (ownerId, id, status, data) => {
      if (!current || current.ownerId !== ownerId || current.id !== id || current.status !== status) return null;
      current = { ...current, ...data, updatedAt: NOW };
      return current;
    }),
  };
}

function setup(stored, { realPath = null } = {}) {
  const repository = fakeRepository(stored);
  const resolvePath = vi.fn(async () => realPath);
  return { repository, resolvePath, service: createProjectService({ repository, resolvePath, now: () => NOW }) };
}

async function expectApiError(promise, code) {
  const error = await promise.then(
    () => expect.unreachable('expected an ApiError'),
    (caught) => caught,
  );
  expect(error).toBeInstanceOf(ApiError);
  expect(error.code).toBe(code);
}

describe('project service', () => {
  describe('DTO mapping', () => {
    it('returns DTOs without ownerId and with ISO timestamps', async () => {
      const { service } = setup();
      const project = await service.getProjectById(ACTOR, PROJECT_ID);
      expect(project).not.toHaveProperty('ownerId');
      expect(project).toMatchObject({
        id: PROJECT_ID,
        createdAt: '2026-12-01T10:00:00.000Z',
        updatedAt: '2026-12-02T10:00:00.000Z',
        archivedAt: null,
      });
    });

    it('maps every listed item and passes totalItems through', async () => {
      const { service, repository } = setup();
      const query = { page: 1, pageSize: 20, status: 'active', sortBy: 'updatedAt', sortOrder: 'desc' };
      const result = await service.listProjects(ACTOR, query);
      expect(repository.list).toHaveBeenCalledWith(ACTOR.id, query);
      expect(result.totalItems).toBe(1);
      expect(result.items).toHaveLength(1);
      expect(result.items[0]).not.toHaveProperty('ownerId');
    });

    it('creates the project for the actor', async () => {
      const { service, repository } = setup(null);
      const project = await service.createProject(ACTOR, { name: 'New', techStack: [] });
      expect(repository.create).toHaveBeenCalledWith(ACTOR.id, { name: 'New', techStack: [] });
      expect(project).toMatchObject({ name: 'New', status: 'active', archivedAt: null });
      expect(project).not.toHaveProperty('ownerId');
    });
  });

  describe('404 for malformed, unknown and foreign IDs', () => {
    const operations = [
      ['getProjectById', (service, id) => service.getProjectById(ACTOR, id)],
      ['updateProject', (service, id) => service.updateProject(ACTOR, id, { name: 'X' })],
      ['archiveProject', (service, id) => service.archiveProject(ACTOR, id)],
      ['restoreProject', (service, id) => service.restoreProject(ACTOR, id)],
    ];

    it.each(operations)('%s rejects a malformed ID without touching the repository', async (_name, run) => {
      const { service, repository } = setup();
      await expectApiError(run(service, 'not-a-uuid'), 'RESOURCE_NOT_FOUND');
      expect(repository.findById).not.toHaveBeenCalled();
      expect(repository.updateWhereStatus).not.toHaveBeenCalled();
    });

    it.each(operations)('%s answers 404 for an unknown ID', async (_name, run) => {
      const { service } = setup(null);
      await expectApiError(run(service, PROJECT_ID), 'RESOURCE_NOT_FOUND');
    });

    it.each(operations)("%s answers 404 for another owner's project", async (_name, run) => {
      const { service } = setup(record({ ownerId: '00000000-0000-4000-8000-0000000000a2', status: 'archived' }));
      await expectApiError(run(service, PROJECT_ID), 'RESOURCE_NOT_FOUND');
    });
  });

  describe('localPath', () => {
    it('stores the real path on create and update', async () => {
      const { service, repository, resolvePath } = setup(record(), { realPath: '/real/app' });
      expect((await service.createProject(ACTOR, { name: 'New', localPath: '/link/app' })).localPath).toBe('/real/app');
      expect(repository.create).toHaveBeenCalledWith(ACTOR.id, { name: 'New', localPath: '/real/app' });
      expect((await service.updateProject(ACTOR, PROJECT_ID, { localPath: '/link/app' })).localPath).toBe('/real/app');
      expect(resolvePath).toHaveBeenCalledWith('/link/app');
    });

    it('writes nothing when the folder cannot be used', async () => {
      const { service, repository } = setup();
      await expectApiError(service.createProject(ACTOR, { name: 'New', localPath: '/x' }), 'INVALID_PROJECT_PATH');
      await expectApiError(service.updateProject(ACTOR, PROJECT_ID, { localPath: '/x' }), 'INVALID_PROJECT_PATH');
      expect(repository.create).not.toHaveBeenCalled();
      expect(repository.updateWhereStatus).not.toHaveBeenCalled();
    });

    it('looks at the disk only for a new path', async () => {
      const { service, resolvePath } = setup(record({ localPath: '/gone' }));
      expect((await service.updateProject(ACTOR, PROJECT_ID, { name: 'Renamed' })).localPath).toBe('/gone');
      expect((await service.updateProject(ACTOR, PROJECT_ID, { localPath: null })).localPath).toBeNull();
      expect(resolvePath).not.toHaveBeenCalled();
    });

    it('answers 404 and 409 before it looks at the disk', async () => {
      const missing = setup(null);
      await expectApiError(missing.service.updateProject(ACTOR, PROJECT_ID, { localPath: '/x' }), 'RESOURCE_NOT_FOUND');
      const archived = setup(record({ status: 'archived', archivedAt: NOW }));
      await expectApiError(archived.service.updateProject(ACTOR, PROJECT_ID, { localPath: '/x' }), 'ALREADY_ARCHIVED');
      expect(missing.resolvePath).not.toHaveBeenCalled();
      expect(archived.resolvePath).not.toHaveBeenCalled();
    });
  });

  describe('lifecycle', () => {
    it('updates an active project only while it is active (G-07)', async () => {
      const { service, repository } = setup();
      const updated = await service.updateProject(ACTOR, PROJECT_ID, { name: 'Renamed' });
      expect(repository.updateWhereStatus).toHaveBeenCalledWith(ACTOR.id, PROJECT_ID, 'active', { name: 'Renamed' });
      expect(updated).toMatchObject({ name: 'Renamed', updatedAt: NOW.toISOString() });
    });

    it('refuses to update an archived project with ALREADY_ARCHIVED', async () => {
      const { service } = setup(record({ status: 'archived', archivedAt: NOW }));
      await expectApiError(service.updateProject(ACTOR, PROJECT_ID, { name: 'X' }), 'ALREADY_ARCHIVED');
    });

    it('archives with the archive time from the clock', async () => {
      const { service, repository } = setup();
      const archived = await service.archiveProject(ACTOR, PROJECT_ID);
      expect(repository.updateWhereStatus).toHaveBeenCalledWith(ACTOR.id, PROJECT_ID, 'active', {
        status: 'archived',
        archivedAt: NOW,
      });
      expect(archived).toMatchObject({ status: 'archived', archivedAt: NOW.toISOString() });
    });

    it('refuses a second archive with ALREADY_ARCHIVED and writes nothing', async () => {
      const stored = record({ status: 'archived', archivedAt: new Date('2026-12-10T00:00:00.000Z') });
      const { service } = setup(stored);
      await expectApiError(service.archiveProject(ACTOR, PROJECT_ID), 'ALREADY_ARCHIVED');
      expect((await service.getProjectById(ACTOR, PROJECT_ID)).archivedAt).toBe('2026-12-10T00:00:00.000Z');
    });

    it('restores an archived project and clears archivedAt', async () => {
      const { service, repository } = setup(record({ status: 'archived', archivedAt: NOW }));
      const restored = await service.restoreProject(ACTOR, PROJECT_ID);
      expect(repository.updateWhereStatus).toHaveBeenCalledWith(ACTOR.id, PROJECT_ID, 'archived', {
        status: 'active',
        archivedAt: null,
      });
      expect(restored).toMatchObject({ status: 'active', archivedAt: null });
    });

    it('refuses to restore an active project with NOT_ARCHIVED', async () => {
      const { service } = setup();
      await expectApiError(service.restoreProject(ACTOR, PROJECT_ID), 'NOT_ARCHIVED');
    });
  });
});
