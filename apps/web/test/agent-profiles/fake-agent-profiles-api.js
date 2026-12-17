// An in-memory stand-in for the Agent Profiles endpoints (contract §8.6), with
// the AI Tools, AI Catalog, Knowledge and Projects fakes behind the same fake
// `fetch`. Responses use the real envelopes, so page tests run through the
// real API client and the shared response schemas. Reference checks follow
// the API (G-08): unknown IDs are `not_found`, newly added archived projects
// and documents are `archived`, one `INVALID_REFERENCE` lists them all.
import {
  createAgentProfileInputSchema,
  duplicateAgentProfileInputSchema,
  listAgentProfilesQuerySchema,
  updateAgentProfileInputSchema,
} from '@devpilot/contracts';
import { vi } from 'vitest';

import { createFakeAiCatalogApi } from '../ai-models/fake-ai-catalog-api.js';
import { createFakeAiToolsApi } from '../ai-tools/fake-ai-tools-api.js';
import { createFakeKnowledgeApi } from '../knowledge/fake-knowledge-api.js';

const PREFIX = '/api/v1';

function json(status, body) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

function errorBody(code, details) {
  return { error: { code, message: `${code} (server text)`, requestId: 'req_fake', ...(details ? { details } : {}) } };
}

let clock = Date.parse('2026-12-03T10:00:00.000Z');
const nextTimestamp = () => new Date((clock += 60_000)).toISOString();
let lastId = 0;

/** An Agent Profile DTO with defaults; `overrides` win. */
export function makeProfile(overrides = {}) {
  const createdAt = nextTimestamp();
  lastId += 1;
  return {
    id: `00000000-0000-4000-a000-${String(lastId).padStart(12, '0')}`,
    name: 'Profile',
    description: null,
    role: 'developer',
    instructions: 'Write the code.',
    preferredToolId: null,
    preferredModelId: null,
    capabilities: [],
    projectIds: [],
    knowledgeDocumentIds: [],
    isEnabled: true,
    createdAt,
    updatedAt: createdAt,
    ...overrides,
  };
}

/**
 * `createFakeAgentProfilesApi({ profiles, tools, providers, models, projects, documents })`
 * returns `{ fetch, profiles, requests, failNext, hold, release }` and the other fakes' arrays.
 * - `requests`: every request, `[{ method, path, query, body }]` in order.
 * - `failNext(method, pathPattern, { status, code, details })`: the next
 *   matching profile request answers with that error envelope instead.
 * - `hold()`: profile requests wait until `release()` (to see loading states).
 */
export function createFakeAgentProfilesApi({
  profiles: initialProfiles = [],
  tools = [],
  providers = [],
  models = [],
  projects = [],
  documents = [],
} = {}) {
  const toolsApi = createFakeAiToolsApi(tools);
  const catalogApi = createFakeAiCatalogApi({ providers, models });
  const knowledgeApi = createFakeKnowledgeApi({ projects, documents });
  const profiles = initialProfiles.map((profile) => ({ ...profile }));
  const requests = [];
  const failures = [];
  let held = null;

  function validationError(zodError) {
    const details = zodError.issues.map((issue) => ({
      ...(issue.path.length > 0 ? { field: issue.path.join('.') } : {}),
      code: issue.code,
      message: issue.message,
    }));
    return json(400, errorBody('VALIDATION_ERROR', details));
  }

  /** `INVALID_REFERENCE` details for `input`; `current` holds what the profile already references. */
  function referenceDetails(input, current = { projectIds: [], knowledgeDocumentIds: [] }) {
    const details = [];
    const lookups = {
      preferredToolId: (id) => toolsApi.tools.some((tool) => tool.id === id),
      preferredModelId: (id) => catalogApi.models.some((model) => model.id === id),
    };
    for (const [field, exists] of Object.entries(lookups)) {
      const id = input[field];
      if (id !== undefined && id !== null && !exists(id)) details.push({ field, code: 'not_found', message: 'x' });
    }
    const arrays = {
      projectIds: (id) => {
        const project = knowledgeApi.projects.find((item) => item.id === id);
        return project && { archived: project.status === 'archived' };
      },
      knowledgeDocumentIds: (id) => {
        const document = knowledgeApi.documents.find((item) => item.id === id);
        return document && { archived: document.archivedAt !== null };
      },
    };
    for (const [field, find] of Object.entries(arrays)) {
      (input[field] ?? []).forEach((id, index) => {
        const found = find(id);
        if (!found) details.push({ field: `${field}.${index}`, code: 'not_found', message: 'x' });
        else if (found.archived && !current[field].includes(id)) {
          details.push({ field: `${field}.${index}`, code: 'archived', message: 'x' });
        }
      });
    }
    return details;
  }

  /** Reference arrays come back in ID order, as the API returns them. */
  const sorted = (input) => ({
    ...input,
    ...(input.projectIds ? { projectIds: input.projectIds.toSorted() } : {}),
    ...(input.knowledgeDocumentIds ? { knowledgeDocumentIds: input.knowledgeDocumentIds.toSorted() } : {}),
  });

  function list(query) {
    const parsed = listAgentProfilesQuerySchema.safeParse(query);
    if (!parsed.success) return validationError(parsed.error);
    const { q, role, isEnabled, sortBy, sortOrder, page, pageSize } = parsed.data;
    const needle = q?.toLowerCase();
    const direction = sortOrder === 'asc' ? 1 : -1;
    const matching = profiles
      .filter((profile) => role === undefined || profile.role === role)
      .filter((profile) => isEnabled === undefined || profile.isEnabled === isEnabled)
      .filter((profile) => !needle || `${profile.name} ${profile.description ?? ''} ${profile.instructions}`.toLowerCase().includes(needle))
      .toSorted((a, b) => direction * (a[sortBy] < b[sortBy] ? -1 : a[sortBy] > b[sortBy] ? 1 : 0));
    const totalItems = matching.length;
    return json(200, {
      data: matching.slice((page - 1) * pageSize, page * pageSize),
      meta: { page, pageSize, totalItems, totalPages: totalItems === 0 ? 0 : Math.ceil(totalItems / pageSize) },
    });
  }

  function copyName(name) {
    const names = new Set(profiles.map((profile) => profile.name));
    let candidate = `${name} — Copy`;
    for (let n = 2; names.has(candidate); n += 1) candidate = `${name} — Copy ${n}`;
    return candidate;
  }

  function handle(method, path, query, body) {
    if (path === '/agent-profiles' && method === 'GET') return list(query);
    if (path === '/agent-profiles' && method === 'POST') {
      const parsed = createAgentProfileInputSchema.safeParse(body);
      if (!parsed.success) return validationError(parsed.error);
      const details = referenceDetails(parsed.data);
      if (details.length > 0) return json(422, errorBody('INVALID_REFERENCE', details));
      const profile = makeProfile(sorted(parsed.data));
      profiles.push(profile);
      return json(201, { data: profile });
    }

    const match = path.match(/^\/agent-profiles\/([^/]+)(\/duplicate)?$/);
    const profile = match && profiles.find((item) => item.id === decodeURIComponent(match[1]));
    if (!profile) return json(404, errorBody('RESOURCE_NOT_FOUND'));
    const duplicate = match[2];

    if (!duplicate && method === 'GET') return json(200, { data: profile });
    if (!duplicate && method === 'PATCH') {
      const parsed = updateAgentProfileInputSchema.safeParse(body);
      if (!parsed.success) return validationError(parsed.error);
      const details = referenceDetails(parsed.data, profile);
      if (details.length > 0) return json(422, errorBody('INVALID_REFERENCE', details));
      Object.assign(profile, sorted(parsed.data), { updatedAt: nextTimestamp() });
      return json(200, { data: profile });
    }
    if (duplicate && method === 'POST') {
      const parsed = duplicateAgentProfileInputSchema.safeParse(body);
      if (!parsed.success) return validationError(parsed.error);
      const configuration = Object.fromEntries(
        Object.entries(profile).filter(([key]) => !['id', 'createdAt', 'updatedAt'].includes(key)),
      );
      const copy = makeProfile({ ...configuration, name: parsed.data.name ?? copyName(profile.name) });
      profiles.push(copy);
      return json(201, { data: copy });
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

    if (path.startsWith('/ai-tools')) return toolsApi.fetch(url, init);
    if (path.startsWith('/ai-models') || path.startsWith('/ai-providers')) return catalogApi.fetch(url, init);
    if (!path.startsWith('/agent-profiles')) return knowledgeApi.fetch(url, init);

    if (held) await held.promise;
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
    profiles,
    requests,
    tools: toolsApi.tools,
    models: catalogApi.models,
    projects: knowledgeApi.projects,
    documents: knowledgeApi.documents,
    failNext(method, pathPattern, error) {
      failures.push({ method, pathPattern, ...error });
    },
    hold() {
      let release;
      const promise = new Promise((resolve) => {
        release = resolve;
      });
      held = { promise, release };
    },
    release() {
      held?.release();
      held = null;
    },
  };
}
