// The sample projects (issue #19): valid against the contract. The seed run
// against the database is in seed-database.test.js.
import { createProjectInputSchema, projectSchema } from '@devpilot/contracts';
import { describe, expect, it } from 'vitest';
import { SAMPLE_PROJECT_IDS, SAMPLE_PROJECTS } from '../src/index.js';

const EDITABLE = ['name', 'description', 'techStack', 'repositoryUrl', 'localPath', 'instructions'];
const pick = (object, keys) => Object.fromEntries(keys.map((key) => [key, object[key]]));

describe('sample projects', () => {
  it('has 3–4 projects with unique fixed IDs, at least one archived', () => {
    expect(SAMPLE_PROJECTS.length).toBeGreaterThanOrEqual(3);
    expect(SAMPLE_PROJECTS.length).toBeLessThanOrEqual(4);
    expect(new Set(SAMPLE_PROJECTS.map((p) => p.id))).toEqual(new Set(Object.values(SAMPLE_PROJECT_IDS)));
    expect(SAMPLE_PROJECTS.some((p) => p.status === 'archived')).toBe(true);
    expect(SAMPLE_PROJECTS.some((p) => p.status === 'active')).toBe(true);
  });

  it.each(SAMPLE_PROJECTS.map((p) => [p.name, p]))('%s is already a normalized create payload', (_name, project) => {
    const input = pick(project, EDITABLE);
    expect(createProjectInputSchema.parse(input)).toEqual(input);
  });

  it.each(SAMPLE_PROJECTS.map((p) => [p.name, p]))('%s maps to a valid Project DTO', (_name, project) => {
    const now = '2026-12-14T00:00:00.000Z';
    const dto = {
      ...project,
      createdAt: now,
      updatedAt: now,
      archivedAt: project.archivedAt?.toISOString() ?? null,
    };
    expect(projectSchema.parse(dto)).toEqual(dto);
  });

  it('marks every record as a sample', () => {
    for (const project of SAMPLE_PROJECTS) expect(project.description).toMatch(/^Sample project\./);
  });
});
