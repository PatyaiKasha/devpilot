// The starter agent profiles (issue #45): the six ROADMAP S6 templates, valid
// against the contract, referencing only sample records the API would accept
// (G-08). The seed run against the database is in seed-database.test.js.
import { agentProfileSchema, createAgentProfileInputSchema } from '@devpilot/contracts';
import { describe, expect, it } from 'vitest';
import {
  SAMPLE_AGENT_PROFILE_IDS,
  SAMPLE_AGENT_PROFILES,
  SAMPLE_AI_MODEL_IDS,
  SAMPLE_AI_MODELS,
  SAMPLE_AI_PROVIDER_IDS,
  SAMPLE_AI_TOOL_IDS,
  SAMPLE_AI_TOOLS,
  SAMPLE_KNOWLEDGE_DOCUMENT_IDS,
  SAMPLE_KNOWLEDGE_DOCUMENTS,
  SAMPLE_PROJECT_IDS,
  SAMPLE_PROJECTS,
  SAMPLE_TASK_IDS,
  seeds,
} from '../src/index.js';

const EDITABLE = [
  'name',
  'description',
  'role',
  'instructions',
  'preferredToolId',
  'preferredModelId',
  'capabilities',
  'projectIds',
  'knowledgeDocumentIds',
  'isEnabled',
];
const pick = (object, keys) => Object.fromEntries(keys.map((key) => [key, object[key]]));
const NOW = '2026-12-17T00:00:00.000Z';
const byId = (records) => new Map(records.map((record) => [record.id, record]));

describe('starter agent profiles', () => {
  it('are the six ROADMAP S6 templates and the orchestrator (ADR-008)', () => {
    expect(SAMPLE_AGENT_PROFILES.map((profile) => profile.name)).toEqual([
      'Architect',
      'Planner',
      'Developer',
      'Code Reviewer',
      'QA Engineer',
      'Researcher',
      'Orchestrator',
    ]);
  });

  it('have unique fixed IDs', () => {
    expect(new Set(SAMPLE_AGENT_PROFILES.map((p) => p.id))).toEqual(new Set(Object.values(SAMPLE_AGENT_PROFILE_IDS)));
    expect(SAMPLE_AGENT_PROFILES).toHaveLength(Object.keys(SAMPLE_AGENT_PROFILE_IDS).length);
  });

  it('show enabled and disabled profiles, with and without preferences and references', () => {
    expect(SAMPLE_AGENT_PROFILES.filter((p) => !p.isEnabled)).toHaveLength(1);
    expect(SAMPLE_AGENT_PROFILES.some((p) => p.preferredToolId === null)).toBe(true);
    expect(SAMPLE_AGENT_PROFILES.some((p) => p.preferredModelId === null)).toBe(true);
    expect(SAMPLE_AGENT_PROFILES.some((p) => p.projectIds.length === 0)).toBe(true);
    expect(SAMPLE_AGENT_PROFILES.some((p) => p.projectIds.length > 1)).toBe(true);
    expect(SAMPLE_AGENT_PROFILES.some((p) => p.knowledgeDocumentIds.length === 0)).toBe(true);
  });

  it('only reference sample tools and models, active projects and non-archived documents (G-08)', () => {
    const tools = byId(SAMPLE_AI_TOOLS);
    const models = byId(SAMPLE_AI_MODELS);
    const projects = byId(SAMPLE_PROJECTS);
    const documents = byId(SAMPLE_KNOWLEDGE_DOCUMENTS);
    for (const profile of SAMPLE_AGENT_PROFILES) {
      if (profile.preferredToolId !== null) expect(tools.has(profile.preferredToolId)).toBe(true);
      if (profile.preferredModelId !== null) expect(models.has(profile.preferredModelId)).toBe(true);
      for (const projectId of profile.projectIds) expect(projects.get(projectId)?.status).toBe('active');
      for (const documentId of profile.knowledgeDocumentIds) {
        expect(documents.has(documentId)).toBe(true);
        expect(documents.get(documentId).archivedAt).toBeNull();
      }
    }
  });

  it.each(SAMPLE_AGENT_PROFILES.map((p) => [p.name, p]))('%s is already a normalized create payload', (_name, profile) => {
    const input = pick(profile, EDITABLE);
    expect(createAgentProfileInputSchema.parse(input)).toEqual(input);
  });

  it.each(SAMPLE_AGENT_PROFILES.map((p) => [p.name, p]))('%s maps to a valid Agent Profile DTO', (_name, profile) => {
    const dto = { ...profile, createdAt: NOW, updatedAt: NOW };
    expect(agentProfileSchema.parse(dto)).toEqual(dto);
  });

  it('mark every record as a sample and store no execution state', () => {
    for (const profile of SAMPLE_AGENT_PROFILES) {
      expect(profile.description).toMatch(/^Sample profile\./);
      expect(Object.keys(profile).toSorted()).toEqual(['id', ...EDITABLE].toSorted());
    }
  });

  it('use IDs that no other sample shares', () => {
    const all = [
      SAMPLE_PROJECT_IDS,
      SAMPLE_TASK_IDS,
      SAMPLE_AI_TOOL_IDS,
      SAMPLE_AI_PROVIDER_IDS,
      SAMPLE_AI_MODEL_IDS,
      SAMPLE_KNOWLEDGE_DOCUMENT_IDS,
      SAMPLE_AGENT_PROFILE_IDS,
    ].flatMap((ids) => Object.values(ids));
    expect(new Set(all).size).toBe(all.length);
  });

  it('run after every seed they reference', () => {
    const names = seeds.map((seed) => seed.name);
    for (const referenced of ['projects', 'ai-tools', 'ai-models', 'knowledge-documents']) {
      expect(names.indexOf('agent-profiles')).toBeGreaterThan(names.indexOf(referenced));
    }
  });
});
