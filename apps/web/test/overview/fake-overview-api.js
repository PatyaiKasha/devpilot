// `GET /overview` (contract §8.8) over the in-memory projects and tasks of
// fake-tasks-api.js, computed by the same rules as the API's service:
// archived records are left out, G-02 orders My Focus, G-13 lists every
// status. Responses use the real envelope, so page tests run through the
// real API client and the shared overview schema.
import { buildTasksByStatus, overviewQuerySchema, TASK_PRIORITIES } from '@devpilot/contracts';
import { vi } from 'vitest';

import { createFakeTasksApi } from '../tasks/fake-tasks-api.js';

const OPEN = new Set(['todo', 'in_progress', 'in_review']);

function json(status, body) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

const byUpdatedDesc = (a, b) => (a.updatedAt < b.updatedAt ? 1 : a.updatedAt > b.updatedAt ? -1 : 0);

/** G-02: overdue first, then priority urgent → low, then due date (nulls last), then most recently updated. */
function focusOrder(today) {
  return (a, b) => {
    const overdue = (task) => (task.dueDate !== null && task.dueDate < today ? 0 : 1);
    return (
      overdue(a) - overdue(b) ||
      TASK_PRIORITIES.indexOf(b.priority) - TASK_PRIORITIES.indexOf(a.priority) ||
      (a.dueDate ?? '9999-12-31').localeCompare(b.dueDate ?? '9999-12-31') ||
      byUpdatedDesc(a, b)
    );
  };
}

export function computeOverview({ projects, tasks }, query, today) {
  const activeProjects = projects.filter((project) => project.status === 'active');
  const liveTasks = tasks.filter((task) => task.archivedAt === null);
  const counts = Object.groupBy(liveTasks, (task) => task.status);
  const countOf = (status) => counts[status]?.length ?? 0;
  return {
    metrics: {
      activeProjectCount: activeProjects.length,
      openTaskCount: liveTasks.filter((task) => OPEN.has(task.status)).length,
      completedTaskCount: countOf('done'),
    },
    tasksByStatus: buildTasksByStatus(Object.fromEntries(Object.keys(counts).map((status) => [status, countOf(status)]))),
    recentProjects: activeProjects.toSorted(byUpdatedDesc).slice(0, query.recentProjectsLimit),
    recentTasks: liveTasks.toSorted(byUpdatedDesc).slice(0, query.recentTasksLimit),
    myFocusTasks: liveTasks
      .filter((task) => OPEN.has(task.status))
      .toSorted(focusOrder(today))
      .slice(0, query.recentTasksLimit),
  };
}

/**
 * `createFakeOverviewApi({ projects, tasks, today })`: the fake Tasks API
 * (with Projects) plus `GET /overview`. `today` is the UTC date My Focus
 * counts as today. `failNext('GET', /^\/overview$/, …)` and `hold()` work
 * for the Overview too.
 */
export function createFakeOverviewApi({ projects = [], tasks = [], today = '2026-12-16' } = {}) {
  const api = createFakeTasksApi({ projects, tasks });
  const tasksFetch = api.fetch;
  const overviewFailures = [];
  let held = null;

  api.fetch = vi.fn(async (url, init = {}) => {
    const { pathname, searchParams } = new URL(url);
    if (!pathname.endsWith('/overview')) return tasksFetch(url, init);
    const query = Object.fromEntries(searchParams);
    api.requests.push({ method: init.method ?? 'GET', path: '/overview', query, body: undefined });
    if (held) await held.promise;
    if (init.signal?.aborted) throw new DOMException('aborted', 'AbortError');
    const failure = overviewFailures.shift();
    if (failure) {
      return json(failure.status, { error: { code: failure.code, message: 'server text', requestId: 'req_fake' } });
    }
    const parsed = overviewQuerySchema.parse(query);
    return json(200, { data: computeOverview(api, parsed, today) });
  });

  const failNext = api.failNext;
  api.failNext = (method, pathPattern, error) => {
    if (pathPattern.test('/overview')) overviewFailures.push(error);
    else failNext(method, pathPattern, error);
  };
  const { hold, release } = api;
  api.hold = () => {
    hold();
    let resolve;
    held = { promise: new Promise((r) => (resolve = r)), resolve };
  };
  api.release = () => {
    release();
    held?.resolve();
    held = null;
  };
  return api;
}
