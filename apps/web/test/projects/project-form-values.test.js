import { describe, expect, it } from 'vitest';

import {
  changedFields,
  EMPTY_FORM_VALUES,
  fieldErrorsFrom,
  projectToFormValues,
  splitTechStack,
  validateProjectForm,
} from '../../src/features/projects/project-form-values.js';

const values = (overrides) => ({ ...EMPTY_FORM_VALUES, ...overrides });

const project = {
  id: 'p1',
  name: 'Alpha',
  description: null,
  status: 'active',
  techStack: ['React', 'Node.js'],
  repositoryUrl: 'https://example.com/alpha',
  localPath: '/work/alpha',
  instructions: 'Use pnpm.',
  createdAt: '2026-12-01T10:00:00.000Z',
  updatedAt: '2026-12-01T10:00:00.000Z',
  archivedAt: null,
};

describe('validateProjectForm', () => {
  it('returns the normalized create payload (G-16: empty text is null)', () => {
    expect(validateProjectForm(values({ name: '  Alpha ', techStack: ' React, , Node.js,', description: '   ' }))).toEqual({
      input: { name: 'Alpha', description: null, techStack: ['React', 'Node.js'], repositoryUrl: null, localPath: null, instructions: null },
    });
  });

  it('requires a name that is not only whitespace', () => {
    expect(validateProjectForm(values({ name: '  ' })).errors).toEqual({ name: 'Enter a project name.' });
  });

  it('enforces the contract lengths', () => {
    const { errors } = validateProjectForm(
      values({ name: 'x'.repeat(101), description: 'x'.repeat(2001), instructions: 'x'.repeat(20001) }),
    );
    expect(errors).toEqual({
      name: 'Use at most 100 characters.',
      description: 'Use at most 2,000 characters.',
      instructions: 'Use at most 20,000 characters.',
    });
  });

  it('accepts only http(s) repository URLs', () => {
    expect(validateProjectForm(values({ name: 'A', repositoryUrl: 'ftp://example.com' })).errors).toEqual({
      repositoryUrl: 'Enter a full http:// or https:// address.',
    });
    expect(validateProjectForm(values({ name: 'A', repositoryUrl: 'example.com' })).errors).toHaveProperty('repositoryUrl');
    expect(validateProjectForm(values({ name: 'A', repositoryUrl: ' http://example.com ' })).input.repositoryUrl).toBe(
      'http://example.com',
    );
  });

  it('accepts only an absolute local folder without ".."', () => {
    const message = 'Enter a full path that starts with / and has no “..” parts.';
    for (const localPath of ['work/alpha', '~/work', '/work/../etc']) {
      expect(validateProjectForm(values({ name: 'A', localPath })).errors).toEqual({ localPath: message });
    }
    expect(validateProjectForm(values({ name: 'A', localPath: `/${'x'.repeat(1024)}` })).errors).toEqual({
      localPath: 'Use at most 1,024 characters.',
    });
    expect(validateProjectForm(values({ name: 'A', localPath: ' /work/alpha ' })).input.localPath).toBe('/work/alpha');
  });

  it('rejects duplicate, too long or too many technologies (G-04)', () => {
    const message = 'List up to 20 different technologies of at most 50 characters each.';
    expect(validateProjectForm(values({ name: 'A', techStack: 'React, React' })).errors).toEqual({ techStack: message });
    expect(validateProjectForm(values({ name: 'A', techStack: 'x'.repeat(51) })).errors).toEqual({ techStack: message });
    const many = Array.from({ length: 21 }, (_, index) => `t${index}`).join(',');
    expect(validateProjectForm(values({ name: 'A', techStack: many })).errors).toEqual({ techStack: message });
  });
});

describe('splitTechStack', () => {
  it('splits on commas and drops blank items', () => {
    expect(splitTechStack(' Next.js ,, PostgreSQL , ')).toEqual(['Next.js', 'PostgreSQL']);
    expect(splitTechStack('')).toEqual([]);
  });
});

describe('fieldErrorsFrom', () => {
  it('maps API details by the first segment of `field`, first message wins', () => {
    expect(
      fieldErrorsFrom([
        { field: 'techStack.2', code: 'too_big', message: 'x' },
        { field: 'name', code: 'too_small', message: 'x' },
        { field: 'name', code: 'too_big', message: 'x' },
        { field: 'ownerId', code: 'unrecognized_keys', message: 'x' },
        { code: 'custom', message: 'root' },
      ]),
    ).toEqual({
      techStack: 'List up to 20 different technologies of at most 50 characters each.',
      name: 'Enter a project name.',
    });
  });
});

describe('projectToFormValues and changedFields', () => {
  it('turns nulls into empty inputs and the tech stack into a list', () => {
    expect(projectToFormValues(project)).toEqual({
      name: 'Alpha',
      description: '',
      techStack: 'React, Node.js',
      repositoryUrl: 'https://example.com/alpha',
      localPath: '/work/alpha',
      instructions: 'Use pnpm.',
    });
  });

  it('an unchanged form yields no changes', () => {
    const { input } = validateProjectForm(projectToFormValues(project));
    expect(changedFields(project, input)).toEqual({});
  });

  it('lists only the fields that differ, with arrays compared by items and order', () => {
    const { input } = validateProjectForm(
      values({ ...projectToFormValues(project), techStack: 'Node.js, React', repositoryUrl: '' }),
    );
    expect(changedFields(project, input)).toEqual({ techStack: ['Node.js', 'React'], repositoryUrl: null });
  });
});
