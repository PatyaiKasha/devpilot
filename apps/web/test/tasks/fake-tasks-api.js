// An in-memory stand-in for the Tasks endpoints (contract §8.2), with the
// Projects endpoints of fake-projects-api.js behind the same fake `fetch`.
// Responses use the real envelopes, so page tests run through the real API
// client and the shared response schemas.
import {
  createTaskInputSchema,
  jiraImportQuerySchema,
  listTasksQuerySchema,
  TASK_PRIORITIES,
  updateTaskInputSchema,
  updateTaskStatusInputSchema,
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

/** A Task DTO with defaults; `overrides` win. IDs are UUIDs, as the API's. */
export function makeTask(overrides = {}) {
  const createdAt = nextTimestamp();
  lastId += 1;
  return {
    id: `00000000-0000-4000-8000-${String(lastId).padStart(12, '0')}`,
    projectId: null,
    title: 'Task',
    description: null,
    status: 'todo',
    priority: 'medium',
    dueDate: null,
    labels: [],
    jiraUrl: null,
    position: 1000,
    createdAt,
    updatedAt: createdAt,
    archivedAt: null,
    ...overrides,
  };
}

/** The answer of `GET /tasks/jira-import`; `overrides` are values of its task. */
export function makeJiraImport(overrides = {}) {
  return {
    task: {
      title: 'From Jira',
      description: 'Text',
      priority: 'medium',
      dueDate: null,
      labels: [],
      jiraUrl: 'https://example.atlassian.net/browse/ABC-123',
      ...overrides,
    },
    notes: [],
    existingTask: null,
  };
}

function compare(sortBy, a, b) {
  if (sortBy === 'priority') return TASK_PRIORITIES.indexOf(a.priority) - TASK_PRIORITIES.indexOf(b.priority);
  return a[sortBy] < b[sortBy] ? -1 : a[sortBy] > b[sortBy] ? 1 : 0;
}

/**
 * `createFakeTasksApi({ projects, tasks, jiraImport })` returns
 * `{ fetch, tasks, projects, requests, failNext, hold, release }`.
 * - `requests`: every request, tasks and projects, `[{ method, path, query, body }]` in order.
 * - `failNext(method, pathPattern, { status, code, details })`: the next
 *   matching request answers with that error envelope instead.
 * - `hold()`: task requests wait until `release()` (to see loading states).
 */
export function createFakeTasksApi({ projects: initialProjects = [], tasks: initialTasks = [], jiraImport } = {}) {
  const projectsApi = createFakeProjectsApi(initialProjects);
  const tasks = initialTasks.map((task) => ({ ...task }));
  const requests = [];
  const failures = [];
  let held = null;

  const findProject = (id) => projectsApi.projects.find((project) => project.id === id);

  /** The reference error of a project a task would point to, or null. */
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
    const parsed = listTasksQuerySchema.safeParse(query);
    if (!parsed.success) return validationError(parsed.error);
    const { projectId, status, priority, q, dueAfter, dueBefore, sortBy, sortOrder, page, pageSize } = parsed.data;
    if (typeof projectId === 'string' && !findProject(projectId)) return json(404, errorBody('PROJECT_NOT_FOUND'));
    const needle = q?.toLowerCase();
    const matching = tasks
      .filter((task) => task.archivedAt === null)
      .filter((task) => projectId === undefined || task.projectId === projectId)
      .filter((task) => status === undefined || task.status === status)
      .filter((task) => priority === undefined || task.priority === priority)
      .filter((task) => dueAfter === undefined || (task.dueDate !== null && task.dueDate >= dueAfter))
      .filter((task) => dueBefore === undefined || (task.dueDate !== null && task.dueDate <= dueBefore))
      .filter((task) => !needle || `${task.title} ${task.description ?? ''}`.toLowerCase().includes(needle))
      .toSorted((a, b) => (sortOrder === 'asc' ? 1 : -1) * compare(sortBy, a, b));
    const totalItems = matching.length;
    return json(200, {
      data: matching.slice((page - 1) * pageSize, page * pageSize),
      meta: { page, pageSize, totalItems, totalPages: totalItems === 0 ? 0 : Math.ceil(totalItems / pageSize) },
    });
  }

  function handle(method, path, query, body) {
    if (path === '/tasks' && method === 'GET') return list(query);
    if (path === '/tasks' && method === 'POST') {
      const parsed = createTaskInputSchema.safeParse(body);
      if (!parsed.success) return validationError(parsed.error);
      const refError = projectError(parsed.data.projectId);
      if (refError) return refError;
      const task = makeTask(parsed.data);
      tasks.push(task);
      return json(201, { data: task });
    }

    if (path === '/tasks/jira-import' && method === 'GET') {
      const parsed = jiraImportQuerySchema.safeParse(query);
      return parsed.success ? json(200, { data: jiraImport }) : validationError(parsed.error);
    }

    const match = path.match(/^\/tasks\/([^/]+)(\/status|\/archive)?$/);
    const task = match && tasks.find((item) => item.id === decodeURIComponent(match[1]));
    if (!task) return json(404, errorBody('RESOURCE_NOT_FOUND'));
    const action = match[2];

    if (!action && method === 'GET') return json(200, { data: task });
    if (!action && method === 'DELETE') {
      tasks.splice(tasks.indexOf(task), 1);
      return new Response(null, { status: 204 });
    }
    if (task.archivedAt !== null) return json(409, errorBody('ALREADY_ARCHIVED'));
    if (!action && method === 'PATCH') {
      const parsed = updateTaskInputSchema.safeParse(body);
      if (!parsed.success) return validationError(parsed.error);
      if (parsed.data.projectId !== undefined && parsed.data.projectId !== task.projectId) {
        const refError = projectError(parsed.data.projectId);
        if (refError) return refError;
      }
      Object.assign(task, parsed.data, { updatedAt: nextTimestamp() });
      return json(200, { data: task });
    }
    if (action === '/status' && method === 'PATCH') {
      const parsed = updateTaskStatusInputSchema.safeParse(body);
      if (!parsed.success) return validationError(parsed.error);
      Object.assign(task, parsed.data, { updatedAt: nextTimestamp() });
      return json(200, { data: task });
    }
    if (action === '/archive' && method === 'POST') {
      const now = nextTimestamp();
      Object.assign(task, { archivedAt: now, updatedAt: now });
      return json(200, { data: task });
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

    if (!path.startsWith('/tasks')) return projectsApi.fetch(url, init);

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
    tasks,
    projects: projectsApi.projects,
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
