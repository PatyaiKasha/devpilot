// An in-memory stand-in for the Projects endpoints (contract §8.1), served
// through a fake `fetch`. Responses use the real envelopes, so page tests run
// through the real API client and the shared response schemas.
import { createProjectInputSchema, listProjectFoldersQuerySchema, listProjectsQuerySchema, updateProjectInputSchema } from '@devpilot/contracts';
import { vi } from 'vitest';

const PREFIX = '/api/v1';

function json(status, body) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

function errorBody(code, details) {
  return { error: { code, message: `${code} (server text)`, requestId: 'req_fake', ...(details ? { details } : {}) } };
}

let clock = Date.parse('2026-12-01T10:00:00.000Z');
const nextTimestamp = () => new Date((clock += 60_000)).toISOString();

/** A Project DTO with defaults; `overrides` win. */
export function makeProject(overrides = {}) {
  const createdAt = nextTimestamp();
  const archived = overrides.status === 'archived';
  return {
    id: `prj_${Math.random().toString(36).slice(2, 10)}`,
    name: 'Project',
    description: null,
    status: 'active',
    techStack: [],
    repositoryUrl: null,
    localPath: null,
    instructions: null,
    createdAt,
    updatedAt: createdAt,
    archivedAt: archived ? createdAt : null,
    ...overrides,
  };
}

/** GitHub data of a project (contract §7.10) with empty lists; `overrides` win. */
export function makeGitHubData(overrides = {}) {
  const empty = { items: [], hasMore: false };
  return {
    repository: { fullName: 'example/devpilot', url: 'https://github.com/example/devpilot', isPrivate: false },
    pullRequests: empty,
    issues: empty,
    commits: empty,
    fetchedAt: '2026-12-24T10:05:00.000Z',
    ...overrides,
  };
}

/**
 * `createFakeProjectsApi(projects)` returns `{ fetch, projects, requests, failNext }`.
 * - `requests`: `[{ method, path, query, body }]` in order.
 * - `failNext(method, pathPattern, { status, code, details })`: the next
 *   matching request answers with that error envelope instead.
 * - `hold()`: requests wait until `release()` (to see loading states).
 * - `folders`: `{ [path]: listing }` answers of `GET /project-folders`; the
 *   key `''` is the one without `path`. Any other path cannot be used.
 * - `github`: the answer of `GET /projects/:id/github` (`makeGitHubData()`).
 */
export function createFakeProjectsApi(initialProjects = [], { folders = {}, github = makeGitHubData() } = {}) {
  const projects = initialProjects.map((project) => ({ ...project }));
  const requests = [];
  const failures = [];
  let held = null;

  function find(id) {
    return projects.find((project) => project.id === id);
  }

  function list(query) {
    const parsed = listProjectsQuerySchema.safeParse(query);
    if (!parsed.success) return json(400, errorBody('VALIDATION_ERROR'));
    const { status, q, sortBy, sortOrder, page, pageSize } = parsed.data;
    const needle = q?.toLowerCase();
    const matching = projects
      .filter((project) => status === 'all' || project.status === status)
      .filter(
        (project) =>
          !needle || `${project.name} ${project.description ?? ''}`.toLowerCase().includes(needle),
      )
      .toSorted((a, b) => {
        const order = a[sortBy] < b[sortBy] ? -1 : a[sortBy] > b[sortBy] ? 1 : 0;
        return sortOrder === 'asc' ? order : -order;
      });
    const data = matching.slice((page - 1) * pageSize, page * pageSize);
    const totalItems = matching.length;
    return json(200, {
      data,
      meta: { page, pageSize, totalItems, totalPages: totalItems === 0 ? 0 : Math.ceil(totalItems / pageSize) },
    });
  }

  function validationError(zodError) {
    const details = zodError.issues.map((issue) => ({
      ...(issue.path.length > 0 ? { field: issue.path.join('.') } : {}),
      code: issue.code,
      message: issue.message,
    }));
    return json(400, errorBody('VALIDATION_ERROR', details));
  }

  function handle(method, path, query, body) {
    if (path === '/project-folders' && method === 'GET') {
      const parsed = listProjectFoldersQuerySchema.safeParse(query);
      if (!parsed.success) return validationError(parsed.error);
      const listing = folders[parsed.data.path ?? ''];
      return listing ? json(200, { data: listing }) : json(422, errorBody('INVALID_PROJECT_PATH'));
    }
    if (path === '/projects' && method === 'GET') return list(query);
    if (path === '/projects' && method === 'POST') {
      const parsed = createProjectInputSchema.safeParse(body);
      if (!parsed.success) return validationError(parsed.error);
      const project = makeProject(parsed.data);
      projects.push(project);
      return json(201, { data: project });
    }

    const match = path.match(/^\/projects\/([^/]+)(\/archive|\/restore|\/github)?$/);
    const project = match && find(decodeURIComponent(match[1]));
    if (!project) return json(404, errorBody('RESOURCE_NOT_FOUND'));
    const action = match[2];

    if (!action && method === 'GET') return json(200, { data: project });
    if (action === '/github' && method === 'GET') return json(200, { data: github });
    if (!action && method === 'PATCH') {
      if (project.status === 'archived') return json(409, errorBody('ALREADY_ARCHIVED'));
      const parsed = updateProjectInputSchema.safeParse(body);
      if (!parsed.success) return validationError(parsed.error);
      Object.assign(project, parsed.data, { updatedAt: nextTimestamp() });
      return json(200, { data: project });
    }
    if (action === '/archive' && method === 'POST') {
      if (project.status === 'archived') return json(409, errorBody('ALREADY_ARCHIVED'));
      const now = nextTimestamp();
      Object.assign(project, { status: 'archived', archivedAt: now, updatedAt: now });
      return json(200, { data: project });
    }
    if (action === '/restore' && method === 'POST') {
      if (project.status !== 'archived') return json(409, errorBody('NOT_ARCHIVED'));
      Object.assign(project, { status: 'active', archivedAt: null, updatedAt: nextTimestamp() });
      return json(200, { data: project });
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
    projects,
    requests,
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
