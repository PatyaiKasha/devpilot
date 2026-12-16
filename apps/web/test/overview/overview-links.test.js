import { buildTasksByStatus } from '@devpilot/contracts';
import { describe, expect, it } from 'vitest';

import {
  isFirstUse,
  taskListHref,
  tasksWithStatusHref,
} from '../../src/features/overview/overview-links.js';

describe('Overview links', () => {
  it('filters the Tasks list by one status', () => {
    expect(tasksWithStatusHref('in_progress')).toEqual({ pathname: '/tasks', query: { status: 'in_progress' } });
  });

  it('leads a task to its project’s Tasks tab, or to the global tasks', () => {
    expect(taskListHref({ projectId: 'prj_1' })).toEqual({
      pathname: '/projects/[projectId]/tasks',
      query: { projectId: 'prj_1' },
    });
    expect(taskListHref({ projectId: null })).toEqual({ pathname: '/tasks', query: { projectId: 'null' } });
  });

  it('counts as first use only with no active project and no task in any status', () => {
    const overview = (activeProjectCount, counts) => ({
      metrics: { activeProjectCount },
      tasksByStatus: buildTasksByStatus(counts),
    });
    expect(isFirstUse(overview(0, {}))).toBe(true);
    expect(isFirstUse(overview(1, {}))).toBe(false);
    expect(isFirstUse(overview(0, { cancelled: 1 }))).toBe(false);
  });
});
