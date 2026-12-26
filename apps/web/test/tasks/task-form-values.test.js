import { STRING_ARRAY_LIMITS, TASK_LIMITS } from '@devpilot/contracts';
import { describe, expect, it } from 'vitest';

import {
  changedFields,
  emptyTaskFormValues,
  fieldErrorsFrom,
  splitLabels,
  taskToFormValues,
  validateTaskForm,
} from '../../src/features/tasks/task-form-values.js';

import { makeTask } from './fake-tasks-api.js';

const PROJECT = '11111111-1111-4111-8111-111111111111';

describe('task form values', () => {
  it('starts empty with the contract default priority, or with a project preselected', () => {
    expect(emptyTaskFormValues()).toEqual({
      title: '',
      description: '',
      projectId: '',
      priority: 'medium',
      dueDate: '',
      labels: '',
    });
    expect(emptyTaskFormValues({ projectId: PROJECT }).projectId).toBe(PROJECT);
  });

  it('turns the values into the create payload: trimmed, empty as null, labels split', () => {
    const result = validateTaskForm({
      title: '  Write docs ',
      description: '   ',
      projectId: '',
      priority: 'high',
      dueDate: '',
      labels: ' docs, , backend ',
    });
    expect(result).toEqual({
      input: {
        title: 'Write docs',
        description: null,
        projectId: null,
        priority: 'high',
        dueDate: null,
        labels: ['docs', 'backend'],
        jiraUrl: null,
      },
    });
  });

  it('keeps a chosen project and due date', () => {
    const { input } = validateTaskForm({ ...emptyTaskFormValues({ projectId: PROJECT }), title: 'A', dueDate: '2026-12-20' });
    expect(input).toMatchObject({ projectId: PROJECT, dueDate: '2026-12-20' });
  });

  it('reports each field with its own message', () => {
    expect(validateTaskForm(emptyTaskFormValues()).errors).toEqual({ title: 'Enter a task title.' });
    const tooMany = Array.from({ length: STRING_ARRAY_LIMITS.MAX_ITEMS + 1 }, (_, index) => `l${index}`).join(',');
    const { errors } = validateTaskForm({
      ...emptyTaskFormValues(),
      title: 'x'.repeat(TASK_LIMITS.TITLE_MAX + 1),
      description: 'x'.repeat(TASK_LIMITS.DESCRIPTION_MAX + 1),
      dueDate: '2026-02-30',
      labels: tooMany,
    });
    expect(errors).toEqual({
      title: 'Use at most 200 characters.',
      description: 'Use at most 10,000 characters.',
      dueDate: 'Enter a date as YYYY-MM-DD, or leave it empty.',
      labels: 'List up to 20 different labels of at most 50 characters each.',
    });
    expect(validateTaskForm({ ...emptyTaskFormValues(), title: 'A', labels: 'a, a' }).errors).toHaveProperty('labels');
  });

  it('maps API validation details to fields', () => {
    expect(
      fieldErrorsFrom([
        { field: 'labels.2', code: 'too_big', message: 'x' },
        { field: 'unknown', code: 'x', message: 'x' },
        { code: 'custom', message: 'x' },
      ]),
    ).toEqual({ labels: 'List up to 20 different labels of at most 50 characters each.' });
  });

  it('round-trips a task and sends only the changed fields', () => {
    const task = makeTask({ title: 'A', labels: ['x', 'y'], dueDate: '2026-12-20', projectId: PROJECT });
    const values = taskToFormValues(task);
    expect(values).toMatchObject({ labels: 'x, y', dueDate: '2026-12-20', projectId: PROJECT, description: '' });
    expect(changedFields(task, validateTaskForm(values).input)).toEqual({});
    const edited = validateTaskForm({ ...values, title: 'B', projectId: '', labels: 'x,y' }).input;
    expect(changedFields(task, edited)).toEqual({ title: 'B', projectId: null });
  });

  it('splits labels on commas and drops blanks', () => {
    expect(splitLabels(' a ,b,, ')).toEqual(['a', 'b']);
    expect(splitLabels('')).toEqual([]);
  });
});
