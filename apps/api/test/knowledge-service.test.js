// Unit tests of the Knowledge service (architecture §6.6) with an in-memory
// repository: reference and lifecycle rules, error codes and DTO mapping
// (derived `scope`), no database.
import { knowledgeDocumentSchema } from '@devpilot/contracts';
import { describe, expect, it, vi } from 'vitest';

import { ApiError } from '../src/common/errors/api-error.js';
import { createKnowledgeService } from '../src/modules/knowledge/knowledge.service.js';

const ACTOR = { id: '00000000-0000-4000-8000-0000000000a1' };
const DOCUMENT_ID = '00000000-0000-4000-8000-0000000000d1';
const ACTIVE_PROJECT = '00000000-0000-4000-8000-0000000000b1';
const ARCHIVED_PROJECT = '00000000-0000-4000-8000-0000000000b2';
const UNKNOWN_PROJECT = '00000000-0000-4000-8000-0000000000ff';
const NOW = new Date('2026-12-16T12:00:00.000Z');

function record(overrides = {}) {
  return {
    id: DOCUMENT_ID,
    ownerId: ACTOR.id,
    projectId: null,
    title: 'Coding rules',
    category: 'coding_rules',
    content: '## JS',
    tags: ['frontend'],
    createdAt: new Date('2026-12-01T10:00:00.000Z'),
    updatedAt: new Date('2026-12-02T10:00:00.000Z'),
    archivedAt: null,
    ...overrides,
  };
}

/** A repository over one stored document (or none) and two projects of the actor. */
function fakeRepository(stored = record()) {
  let current = stored;
  const projects = new Map([
    [ACTIVE_PROJECT, { status: 'active' }],
    [ARCHIVED_PROJECT, { status: 'archived' }],
  ]);
  const owns = (ownerId, id) => current && current.ownerId === ownerId && current.id === id;
  const tx = {
    lockProject: vi.fn(async (ownerId, id) => (ownerId === ACTOR.id ? (projects.get(id) ?? null) : null)),
    lockDocument: vi.fn(async (ownerId, id) => (owns(ownerId, id) ? current : null)),
    create: vi.fn(async (ownerId, data) => record({ ...data, ownerId })),
    update: vi.fn(async (_id, data) => {
      current = { ...current, ...data, updatedAt: NOW };
      return current;
    }),
  };
  return {
    tx,
    list: vi.fn(async () => ({ items: current ? [current] : [], totalItems: current ? 1 : 0 })),
    findById: vi.fn(async (ownerId, id) => (owns(ownerId, id) ? current : null)),
    projectExists: vi.fn(async (ownerId, id) => ownerId === ACTOR.id && projects.has(id)),
    transaction: vi.fn((work) => work(tx)),
    updateWhereActive: vi.fn(async (ownerId, id, data) => {
      if (!owns(ownerId, id) || current.archivedAt) return null;
      current = { ...current, ...data, updatedAt: NOW };
      return current;
    }),
  };
}

function setup(stored) {
  const repository = fakeRepository(stored);
  return { repository, service: createKnowledgeService({ repository, now: () => NOW }) };
}

async function expectApiError(promise, code) {
  const error = await promise.then(
    () => expect.unreachable('expected an ApiError'),
    (caught) => caught,
  );
  expect(error).toBeInstanceOf(ApiError);
  expect(error.code).toBe(code);
}

const createInput = (overrides = {}) => ({
  projectId: null,
  title: 'New',
  category: 'notes',
  content: 'Body',
  tags: [],
  ...overrides,
});

describe('Knowledge service', () => {
  it('maps records to contract DTOs without the owner, with a derived scope', async () => {
    const global = await setup().service.getDocumentById(ACTOR, DOCUMENT_ID);
    expect(global).not.toHaveProperty('ownerId');
    expect(global).toMatchObject({ projectId: null, scope: 'global', createdAt: '2026-12-01T10:00:00.000Z' });
    expect(knowledgeDocumentSchema.safeParse(global).success).toBe(true);

    const project = await setup(record({ projectId: ACTIVE_PROJECT })).service.getDocumentById(ACTOR, DOCUMENT_ID);
    expect(project).toMatchObject({ projectId: ACTIVE_PROJECT, scope: 'project' });
    expect(knowledgeDocumentSchema.safeParse(project).success).toBe(true);
  });

  it('answers 404 for a malformed, unknown or foreign document ID', async () => {
    await expectApiError(setup().service.getDocumentById(ACTOR, 'nope'), 'RESOURCE_NOT_FOUND');
    await expectApiError(setup(null).service.getDocumentById(ACTOR, DOCUMENT_ID), 'RESOURCE_NOT_FOUND');
    await expectApiError(
      setup(record({ ownerId: 'someone-else' })).service.getDocumentById(ACTOR, DOCUMENT_ID),
      'RESOURCE_NOT_FOUND',
    );
  });

  describe('createDocument', () => {
    it('locks an active project and stores the input as is', async () => {
      const { service, repository } = setup(null);
      const document = await service.createDocument(ACTOR, createInput({ projectId: ACTIVE_PROJECT }));
      expect(repository.tx.lockProject).toHaveBeenCalledWith(ACTOR.id, ACTIVE_PROJECT);
      expect(repository.tx.create).toHaveBeenCalledWith(ACTOR.id, createInput({ projectId: ACTIVE_PROJECT }));
      expect(document).toMatchObject({ projectId: ACTIVE_PROJECT, scope: 'project', title: 'New' });
    });

    it('does not look up a project for a global document', async () => {
      const { service, repository } = setup(null);
      expect((await service.createDocument(ACTOR, createInput())).scope).toBe('global');
      expect(repository.tx.lockProject).not.toHaveBeenCalled();
    });

    it.each([
      ['an unknown project', UNKNOWN_PROJECT, 'PROJECT_NOT_FOUND'],
      ['a malformed project ID', 'nope', 'PROJECT_NOT_FOUND'],
      ['an archived project', ARCHIVED_PROJECT, 'PROJECT_ARCHIVED'],
    ])('rejects %s', async (_case, projectId, code) => {
      const { service, repository } = setup(null);
      await expectApiError(service.createDocument(ACTOR, createInput({ projectId })), code);
      expect(repository.tx.create).not.toHaveBeenCalled();
    });
  });

  describe('updateDocument', () => {
    it('does not re-check the project when projectId does not change', async () => {
      const { service, repository } = setup(record({ projectId: ARCHIVED_PROJECT }));
      const document = await service.updateDocument(ACTOR, DOCUMENT_ID, { projectId: ARCHIVED_PROJECT, title: 'R' });
      expect(repository.tx.lockProject).not.toHaveBeenCalled();
      expect(document).toMatchObject({ title: 'R', scope: 'project' });
    });

    it('checks a new project and moves the document into it', async () => {
      const { service, repository } = setup();
      const document = await service.updateDocument(ACTOR, DOCUMENT_ID, { projectId: ACTIVE_PROJECT });
      expect(repository.tx.lockProject).toHaveBeenCalledWith(ACTOR.id, ACTIVE_PROJECT);
      expect(document).toMatchObject({ projectId: ACTIVE_PROJECT, scope: 'project' });
    });

    it('makes a project document global without a project check', async () => {
      const { service, repository } = setup(record({ projectId: ARCHIVED_PROJECT }));
      const document = await service.updateDocument(ACTOR, DOCUMENT_ID, { projectId: null });
      expect(repository.tx.lockProject).not.toHaveBeenCalled();
      expect(document).toMatchObject({ projectId: null, scope: 'global' });
    });

    it('passes only the given fields to the update', async () => {
      const { service, repository } = setup();
      await service.updateDocument(ACTOR, DOCUMENT_ID, { tags: ['a', 'b'] });
      expect(repository.tx.update).toHaveBeenCalledWith(DOCUMENT_ID, { tags: ['a', 'b'] });
    });

    it.each([
      ['an unknown document', DOCUMENT_ID, record({ ownerId: 'someone-else' }), { title: 'X' }, 'RESOURCE_NOT_FOUND'],
      ['a malformed document ID', 'nope', record(), { title: 'X' }, 'RESOURCE_NOT_FOUND'],
      ['an archived document', DOCUMENT_ID, record({ archivedAt: NOW }), { title: 'X' }, 'ALREADY_ARCHIVED'],
      ['a move to an archived project', DOCUMENT_ID, record(), { projectId: ARCHIVED_PROJECT }, 'PROJECT_ARCHIVED'],
      ['a move to an unknown project', DOCUMENT_ID, record(), { projectId: UNKNOWN_PROJECT }, 'PROJECT_NOT_FOUND'],
    ])('rejects %s', async (_case, documentId, stored, input, code) => {
      const { service, repository } = setup(stored);
      await expectApiError(service.updateDocument(ACTOR, documentId, input), code);
      expect(repository.tx.update).not.toHaveBeenCalled();
    });
  });

  describe('archiveDocument', () => {
    it('archives with the current time and keeps every other field', async () => {
      const { service, repository } = setup(record({ projectId: ARCHIVED_PROJECT }));
      const document = await service.archiveDocument(ACTOR, DOCUMENT_ID);
      expect(repository.updateWhereActive).toHaveBeenCalledWith(ACTOR.id, DOCUMENT_ID, { archivedAt: NOW });
      expect(document).toMatchObject({ archivedAt: NOW.toISOString(), title: 'Coding rules', scope: 'project' });
    });

    it('answers 409 for an archived document and 404 for an unknown or malformed one', async () => {
      await expectApiError(setup(record({ archivedAt: NOW })).service.archiveDocument(ACTOR, DOCUMENT_ID), 'ALREADY_ARCHIVED');
      await expectApiError(setup(null).service.archiveDocument(ACTOR, DOCUMENT_ID), 'RESOURCE_NOT_FOUND');
      const { service, repository } = setup();
      await expectApiError(service.archiveDocument(ACTOR, 'nope'), 'RESOURCE_NOT_FOUND');
      expect(repository.updateWhereActive).not.toHaveBeenCalled();
    });
  });

  describe('listDocuments', () => {
    it('checks a projectId filter, but not null or an omitted one', async () => {
      const { service, repository } = setup();
      await service.listDocuments(ACTOR, { projectId: ARCHIVED_PROJECT });
      await service.listDocuments(ACTOR, { projectId: null });
      const { items, totalItems } = await service.listDocuments(ACTOR, {});
      expect(items[0]).toMatchObject({ id: DOCUMENT_ID, scope: 'global' });
      expect(totalItems).toBe(1);
      expect(repository.projectExists).toHaveBeenCalledTimes(1);
      await expectApiError(service.listDocuments(ACTOR, { projectId: 'nope' }), 'PROJECT_NOT_FOUND');
      await expectApiError(service.listDocuments(ACTOR, { projectId: UNKNOWN_PROJECT }), 'PROJECT_NOT_FOUND');
      expect(repository.list).toHaveBeenCalledTimes(3);
    });
  });
});
