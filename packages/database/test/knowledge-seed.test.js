// The sample knowledge documents (issue #40): valid against the contract,
// global and project documents, every category, one archived. The seed run
// against the database is in seed-database.test.js.
import {
  createKnowledgeDocumentInputSchema,
  deriveKnowledgeScope,
  KNOWLEDGE_CATEGORIES,
  knowledgeDocumentSchema,
} from '@devpilot/contracts';
import { describe, expect, it } from 'vitest';
import {
  SAMPLE_AI_MODEL_IDS,
  SAMPLE_AI_PROVIDER_IDS,
  SAMPLE_AI_TOOL_IDS,
  SAMPLE_KNOWLEDGE_DOCUMENT_IDS,
  SAMPLE_KNOWLEDGE_DOCUMENTS,
  SAMPLE_PROJECT_IDS,
  SAMPLE_PROJECTS,
  SAMPLE_TASK_IDS,
  seeds,
} from '../src/index.js';

const EDITABLE = ['projectId', 'title', 'category', 'content', 'tags'];
const pick = (object, keys) => Object.fromEntries(keys.map((key) => [key, object[key]]));
const NOW = '2026-12-16T00:00:00.000Z';
const toDto = (document) => ({
  ...document,
  scope: deriveKnowledgeScope(document.projectId),
  createdAt: NOW,
  updatedAt: NOW,
  archivedAt: document.archivedAt?.toISOString() ?? null,
});

describe('sample knowledge documents', () => {
  it('have unique fixed IDs', () => {
    expect(new Set(SAMPLE_KNOWLEDGE_DOCUMENTS.map((d) => d.id))).toEqual(new Set(Object.values(SAMPLE_KNOWLEDGE_DOCUMENT_IDS)));
    expect(SAMPLE_KNOWLEDGE_DOCUMENTS).toHaveLength(Object.keys(SAMPLE_KNOWLEDGE_DOCUMENT_IDS).length);
  });

  it('cover every category, global and project documents, and one archived document', () => {
    expect(new Set(SAMPLE_KNOWLEDGE_DOCUMENTS.map((d) => d.category))).toEqual(new Set(KNOWLEDGE_CATEGORIES));
    expect(SAMPLE_KNOWLEDGE_DOCUMENTS.some((d) => d.projectId === null)).toBe(true);
    expect(SAMPLE_KNOWLEDGE_DOCUMENTS.some((d) => d.projectId !== null)).toBe(true);
    expect(SAMPLE_KNOWLEDGE_DOCUMENTS.filter((d) => d.archivedAt !== null)).toHaveLength(1);
  });

  it('only reference sample projects, and active documents only active ones', () => {
    const projects = new Map(SAMPLE_PROJECTS.map((p) => [p.id, p]));
    for (const document of SAMPLE_KNOWLEDGE_DOCUMENTS) {
      if (document.projectId === null) continue;
      const project = projects.get(document.projectId);
      expect(project).toBeDefined();
      // The API refuses new documents under an archived project (architecture §6.6).
      if (project.status === 'archived') expect(document.archivedAt).not.toBeNull();
    }
  });

  it.each(SAMPLE_KNOWLEDGE_DOCUMENTS.map((d) => [d.title, d]))('%s is already a normalized create payload', (_title, document) => {
    const input = pick(document, EDITABLE);
    expect(createKnowledgeDocumentInputSchema.parse(input)).toEqual(input);
  });

  it.each(SAMPLE_KNOWLEDGE_DOCUMENTS.map((d) => [d.title, d]))('%s maps to a valid Knowledge DTO', (_title, document) => {
    expect(knowledgeDocumentSchema.parse(toDto(document))).toEqual(toDto(document));
  });

  it('never store scope', () => {
    for (const document of SAMPLE_KNOWLEDGE_DOCUMENTS) expect(document).not.toHaveProperty('scope');
  });

  it('mark every record as a sample', () => {
    for (const document of SAMPLE_KNOWLEDGE_DOCUMENTS) expect(document.content).toMatch(/^Sample document\./);
  });

  it('use IDs that no other sample shares', () => {
    const all = [
      SAMPLE_PROJECT_IDS,
      SAMPLE_TASK_IDS,
      SAMPLE_AI_TOOL_IDS,
      SAMPLE_AI_PROVIDER_IDS,
      SAMPLE_AI_MODEL_IDS,
      SAMPLE_KNOWLEDGE_DOCUMENT_IDS,
    ].flatMap((ids) => Object.values(ids));
    expect(new Set(all).size).toBe(all.length);
  });

  it('run after the projects seed', () => {
    const names = seeds.map((seed) => seed.name);
    expect(names.indexOf('knowledge-documents')).toBeGreaterThan(names.indexOf('projects'));
  });
});
