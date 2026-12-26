// The sample tasks (issue #24): valid against the contract and spread over
// projects, global tasks and every status. The seed run against the database
// is in seed-database.test.js.
import { createTaskInputSchema, TASK_STATUSES, taskSchema } from '@devpilot/contracts';
import { describe, expect, it } from 'vitest';
import { SAMPLE_PROJECT_IDS, SAMPLE_TASK_IDS, SAMPLE_TASKS, seeds } from '../src/index.js';

const EDITABLE = ['projectId', 'title', 'description', 'priority', 'dueDate', 'labels'];
const pick = (object, keys) => Object.fromEntries(keys.map((key) => [key, object[key]]));
const byScope = (task) => task.projectId ?? 'global';

describe('sample tasks', () => {
  it('has 8–12 tasks with unique fixed IDs', () => {
    expect(SAMPLE_TASKS.length).toBeGreaterThanOrEqual(8);
    expect(SAMPLE_TASKS.length).toBeLessThanOrEqual(12);
    expect(new Set(SAMPLE_TASKS.map((t) => t.id))).toEqual(new Set(Object.values(SAMPLE_TASK_IDS)));
  });

  it('covers every status, global and project tasks, and one archived task', () => {
    expect(new Set(SAMPLE_TASKS.map((t) => t.status))).toEqual(new Set(TASK_STATUSES));
    expect(SAMPLE_TASKS.some((t) => t.projectId === null)).toBe(true);
    expect(SAMPLE_TASKS.some((t) => t.projectId !== null)).toBe(true);
    expect(SAMPLE_TASKS.filter((t) => t.archivedAt !== null)).toHaveLength(1);
  });

  it('only references sample projects', () => {
    const projectIds = new Set(Object.values(SAMPLE_PROJECT_IDS));
    for (const task of SAMPLE_TASKS) if (task.projectId !== null) expect(projectIds.has(task.projectId)).toBe(true);
  });

  it('numbers positions 1000, 2000, … within each scope (G-12)', () => {
    const scopes = Map.groupBy(SAMPLE_TASKS, byScope);
    for (const tasks of scopes.values()) {
      expect(tasks.map((t) => t.position)).toEqual(tasks.map((_, index) => (index + 1) * 1000));
    }
  });

  it.each(SAMPLE_TASKS.map((t) => [t.title, t]))('%s is already a normalized create payload', (_title, task) => {
    const input = pick(task, EDITABLE);
    expect(createTaskInputSchema.parse(input)).toEqual({ ...input, jiraUrl: null });
  });

  it.each(SAMPLE_TASKS.map((t) => [t.title, t]))('%s maps to a valid Task DTO', (_title, task) => {
    const now = '2026-12-16T00:00:00.000Z';
    const dto = { ...task, jiraUrl: null, createdAt: now, updatedAt: now, archivedAt: task.archivedAt?.toISOString() ?? null };
    expect(taskSchema.parse(dto)).toEqual(dto);
  });

  it('marks every record as a sample', () => {
    for (const task of SAMPLE_TASKS) expect(task.description).toMatch(/^Sample task\./);
  });

  it('runs after the projects seed', () => {
    const names = seeds.map((seed) => seed.name);
    expect(names.indexOf('tasks')).toBeGreaterThan(names.indexOf('projects'));
  });
});
