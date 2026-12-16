// An in-memory stand-in for the Knowledge endpoints (contract §8.7), with the
// Projects endpoints of fake-projects-api.js behind the same fake `fetch`.
// Responses use the real envelopes, so page tests run through the real API
// client and the shared response schemas.
import {
  createKnowledgeDocumentInputSchema,
  deriveKnowledgeScope,
  listKnowledgeDocumentsQuerySchema,
  updateKnowledgeDocumentInputSchema,
} from '@devpilot/contracts';
import { vi } from 'vitest';

import { createFakeProjectsApi } from '../projects/fake-projects-api.js';

const PREFIX = '/api/v1';

function json(status, body) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

function errorBody(code, details) {
  return { error: { code, message: `${code} (server text)`, requestId: 'req_fake', ...(details ? { details } : {}) } };
}

let clock = Date.parse('2026-12-02T10:00:00.000Z');
const nextTimestamp = () => new Date((clock += 60_000)).toISOString();
let lastId = 0;

/** A Knowledge DTO with defaults; `overrides` win and `scope` follows `projectId`. */
export function makeDocument(overrides = {}) {
  const createdAt = nextTimestamp();
  lastId += 1;
  const document = {
    id: `00000000-0000-4000-9000-${String(lastId).padStart(12, '0')}`,
    projectId: null,
    title: 'Document',
    category: 'notes',
    content: 'Some *notes*.',
    tags: [],
    createdAt,
    updatedAt: createdAt,
    archivedAt: null,
    ...overrides,
  };
  return { ...document, scope: deriveKnowledgeScope(document.projectId) };
}

/**
 * `createFakeKnowledgeApi({ projects, documents })` returns
 * `{ fetch, documents, projects, requests, failNext }`.
 * - `requests`: every request, documents and projects, `[{ method, path, query, body }]` in order.
 * - `failNext(method, pathPattern, { status, code, details })`: the next
 *   matching request answers with that error envelope instead.
 */
export function createFakeKnowledgeApi({ projects: initialProjects = [], documents: initialDocuments = [] } = {}) {
  const projectsApi = createFakeProjectsApi(initialProjects);
  const documents = initialDocuments.map((document) => ({ ...document }));
  const requests = [];
  const failures = [];

  const findProject = (id) => projectsApi.projects.find((project) => project.id === id);

  function projectError(projectId) {
    if (projectId === null) return null;
    const project = findProject(projectId);
    if (!project) return json(404, errorBody('PROJECT_NOT_FOUND'));
    if (project.status !== 'active') return json(422, errorBody('PROJECT_ARCHIVED'));
    return null;
  }

  function validationError(zodError) {
    const details = zodError.issues.map((issue) => ({
      ...(issue.path.length > 0 ? { field: issue.path.join('.') } : {}),
      code: issue.code,
      message: issue.message,
    }));
    return json(400, errorBody('VALIDATION_ERROR', details));
  }

  function list(query) {
    const parsed = listKnowledgeDocumentsQuerySchema.safeParse(query);
    if (!parsed.success) return validationError(parsed.error);
    const { projectId, category, q, sortBy, sortOrder, page, pageSize } = parsed.data;
    if (typeof projectId === 'string' && !findProject(projectId)) return json(404, errorBody('PROJECT_NOT_FOUND'));
    const needle = q?.toLowerCase();
    const direction = sortOrder === 'asc' ? 1 : -1;
    const matching = documents
      .filter((document) => document.archivedAt === null)
      .filter((document) => projectId === undefined || document.projectId === projectId)
      .filter((document) => category === undefined || document.category === category)
      .filter((document) => !needle || `${document.title} ${document.content}`.toLowerCase().includes(needle))
      .toSorted((a, b) => direction * (a[sortBy] < b[sortBy] ? -1 : a[sortBy] > b[sortBy] ? 1 : 0));
    const totalItems = matching.length;
    return json(200, {
      data: matching.slice((page - 1) * pageSize, page * pageSize),
      meta: { page, pageSize, totalItems, totalPages: totalItems === 0 ? 0 : Math.ceil(totalItems / pageSize) },
    });
  }

  function handle(method, path, query, body) {
    if (path === '/knowledge' && method === 'GET') return list(query);
    if (path === '/knowledge' && method === 'POST') {
      const parsed = createKnowledgeDocumentInputSchema.safeParse(body);
      if (!parsed.success) return validationError(parsed.error);
      const refError = projectError(parsed.data.projectId);
      if (refError) return refError;
      const document = makeDocument(parsed.data);
      documents.push(document);
      return json(201, { data: document });
    }

    const match = path.match(/^\/knowledge\/([^/]+)(\/archive)?$/);
    const document = match && documents.find((item) => item.id === decodeURIComponent(match[1]));
    if (!document) return json(404, errorBody('RESOURCE_NOT_FOUND'));
    const archive = match[2];

    if (!archive && method === 'GET') return json(200, { data: document });
    if (document.archivedAt !== null) return json(409, errorBody('ALREADY_ARCHIVED'));
    if (!archive && method === 'PATCH') {
      const parsed = updateKnowledgeDocumentInputSchema.safeParse(body);
      if (!parsed.success) return validationError(parsed.error);
      if (parsed.data.projectId !== undefined && parsed.data.projectId !== document.projectId) {
        const refError = projectError(parsed.data.projectId);
        if (refError) return refError;
      }
      Object.assign(document, parsed.data, { updatedAt: nextTimestamp() });
      document.scope = deriveKnowledgeScope(document.projectId);
      return json(200, { data: document });
    }
    if (archive && method === 'POST') {
      const now = nextTimestamp();
      Object.assign(document, { archivedAt: now, updatedAt: now });
      return json(200, { data: document });
    }
    return json(404, errorBody('RESOURCE_NOT_FOUND'));
  }

  const fetch = vi.fn(async (url, init = {}) => {
    const { pathname, searchParams } = new URL(url);
    const method = init.method ?? 'GET';
    const path = pathname.slice(PREFIX.length);
    const query = Object.fromEntries(searchParams);
    const body = init.body === undefined ? undefined : JSON.parse(init.body);
    requests.push({ method, path, query, body });

    if (!path.startsWith('/knowledge')) return projectsApi.fetch(url, init);
    if (init.signal?.aborted) throw new DOMException('aborted', 'AbortError');

    const index = failures.findIndex((failure) => failure.method === method && failure.pathPattern.test(path));
    if (index !== -1) {
      const [{ status, code, details }] = failures.splice(index, 1);
      return json(status, errorBody(code, details));
    }
    return handle(method, path, query, body);
  });

  return {
    fetch,
    documents,
    projects: projectsApi.projects,
    requests,
    failNext(method, pathPattern, error) {
      failures.push({ method, pathPattern, ...error });
    },
  };
}
