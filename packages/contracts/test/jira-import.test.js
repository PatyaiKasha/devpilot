import { describe, expect, it } from 'vitest';

import { createTaskInputSchema, jiraImportQuerySchema, jiraImportResponseSchema, updateTaskInputSchema } from '../src/index.js';

const jiraUrl = 'https://example.atlassian.net/browse/ABC-123';
const task = { title: 'Add a panel', description: null, priority: 'high', dueDate: null, labels: ['backend'], jiraUrl };
const data = {
  task,
  notes: [{ code: 'description_incomplete', details: ['macro'] }],
  existingTask: { id: 'tsk_1', title: 'Add a panel' },
};
const ok = (value) => jiraImportResponseSchema.safeParse({ data: value }).success;

describe('jiraUrl of a task (contract §7.2)', () => {
  it('is accepted on create, defaults to null and cannot be changed', () => {
    expect(createTaskInputSchema.parse({ title: 'T', jiraUrl }).jiraUrl).toBe(jiraUrl);
    expect(createTaskInputSchema.parse({ title: 'T' }).jiraUrl).toBeNull();
    expect(updateTaskInputSchema.safeParse({ title: 'T', jiraUrl }).success).toBe(false);
  });

  it.each([
    'javascript:alert(1)//.atlassian.net/browse/ABC-1',
    'http://example.atlassian.net/browse/ABC-1',
    'https://example.org/browse/ABC-1',
    'https://example.atlassian.net.example.org/browse/ABC-1',
    'https://example.org/.atlassian.net/browse/ABC-1',
    'https://example.atlassian.net/browse/abc-1',
    'https://example.atlassian.net/browse/ABC-1?x=1',
    'https://example.atlassian.net/wiki/ABC-1',
    '',
  ])('refuses %s', (value) => {
    expect(createTaskInputSchema.safeParse({ title: 'T', jiraUrl: value }).success).toBe(false);
  });
});

describe('Jira import (contract §7.11)', () => {
  it('accepts the contract example; its task is valid input of POST /tasks', () => {
    expect(ok(data)).toBe(true);
    expect(ok({ ...data, notes: [], existingTask: null })).toBe(true);
    expect(createTaskInputSchema.parse(task)).toEqual({ ...task, projectId: null });
  });

  it.each([
    ['an unknown note', { notes: [{ code: 'other', details: [] }] }],
    ['a note detail that is too long', { notes: [{ code: 'macro', details: ['x'.repeat(101)] }] }],
    ['a task without its address', { task: { ...task, jiraUrl: null } }],
    ['an unknown field', { token: 'x' }],
  ])('rejects %s', (_case, overrides) => {
    expect(ok({ ...data, ...overrides })).toBe(false);
  });

  it('trims the query and needs exactly one value', () => {
    expect(jiraImportQuerySchema.parse({ issue: ' ABC-1 ' })).toEqual({ issue: 'ABC-1' });
    for (const query of [{}, { issue: ' ' }, { issue: 'x'.repeat(2049) }, { issue: 'ABC-1', site: 'x' }]) {
      expect(jiraImportQuerySchema.safeParse(query).success).toBe(false);
    }
  });
});
