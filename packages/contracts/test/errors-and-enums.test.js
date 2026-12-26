import { describe, expect, it } from 'vitest';

import {
  AI_TOOL_CATEGORIES,
  ERROR_CODES,
  ERROR_HTTP_STATUS,
  KNOWLEDGE_CATEGORIES,
  PROJECT_STATUSES,
  TASK_PRIORITIES,
  TASK_STATUSES,
  deriveKnowledgeScope,
  errorCodeSchema,
  errorResponseSchema,
  taskStatusSchema,
} from '../src/index.js';

const ok = (schema, value) => schema.safeParse(value).success;

describe('error codes match contract §10 exactly', () => {
  it('has every documented code with its HTTP status', () => {
    expect(ERROR_HTTP_STATUS).toEqual({
      VALIDATION_ERROR: 400,
      UNAUTHORIZED: 401,
      FORBIDDEN: 403,
      RESOURCE_NOT_FOUND: 404,
      PROJECT_NOT_FOUND: 404,
      PROVIDER_NOT_FOUND: 404,
      GITHUB_REPOSITORY_NOT_FOUND: 404,
      JIRA_ISSUE_NOT_FOUND: 404,
      ALREADY_ARCHIVED: 409,
      NOT_ARCHIVED: 409,
      CONFLICT: 409,
      PROJECT_NAME_CONFLICT: 409,
      EXECUTION_FINISHED: 409,
      EXECUTION_NOT_FINISHED: 409,
      EXECUTION_NOT_COMMITTABLE: 409,
      EXECUTION_ALREADY_COMMITTED: 409,
      TASK_IN_USE: 409,
      INVALID_REFERENCE: 422,
      PROJECT_ARCHIVED: 422,
      INVALID_STATUS_TRANSITION: 422,
      INVALID_MODEL_METADATA: 422,
      INVALID_PROJECT_PATH: 422,
      PROJECT_PATH_REQUIRED: 422,
      AGENT_PROFILE_DISABLED: 422,
      GITHUB_REPOSITORY_REQUIRED: 422,
      JIRA_NOT_CONFIGURED: 422,
      INVALID_JIRA_ISSUE: 422,
      RATE_LIMITED: 429,
      INTERNAL_ERROR: 500,
      GITHUB_ACCESS_REFUSED: 502,
      GITHUB_UNAVAILABLE: 502,
      JIRA_ACCESS_REFUSED: 502,
      JIRA_UNAVAILABLE: 502,
      GITHUB_RATE_LIMITED: 503,
      JIRA_RATE_LIMITED: 503,
    });
  });

  it('ERROR_CODES maps each code to itself and is frozen', () => {
    expect(ERROR_CODES.VALIDATION_ERROR).toBe('VALIDATION_ERROR');
    expect(Object.keys(ERROR_CODES)).toEqual(Object.keys(ERROR_HTTP_STATUS));
    expect(Object.isFrozen(ERROR_CODES)).toBe(true);
  });

  it('rejects codes from superseded drafts', () => {
    for (const legacy of ['AUTHENTICATION_REQUIRED', 'ACCESS_DENIED', 'NOT_FOUND']) {
      expect(ok(errorCodeSchema, legacy)).toBe(false);
    }
  });
});

describe('errorResponseSchema (contract §3)', () => {
  const base = { code: 'VALIDATION_ERROR', message: 'The request contains invalid fields.', requestId: 'req_1' };

  it('accepts the documented example with details', () => {
    const body = {
      error: { ...base, details: [{ field: 'name', code: 'too_small', message: 'Name is required.' }] },
    };
    expect(ok(errorResponseSchema, body)).toBe(true);
  });

  it('details and detail.field are optional', () => {
    expect(ok(errorResponseSchema, { error: base })).toBe(true);
    expect(ok(errorResponseSchema, { error: { ...base, details: [{ code: 'x', message: 'y' }] } })).toBe(true);
  });

  it.each([
    ['missing requestId', { error: { code: base.code, message: base.message } }],
    ['unknown code', { error: { ...base, code: 'TEAPOT' } }],
    ['stack trace field', { error: { ...base, stack: 'Error: at ...' } }],
    ['detail without message', { error: { ...base, details: [{ code: 'x' }] } }],
    ['bare error', base],
  ])('rejects %s', (_, body) => {
    expect(ok(errorResponseSchema, body)).toBe(false);
  });
});

describe('domain enums match contract §6', () => {
  it('values and order', () => {
    expect(PROJECT_STATUSES).toEqual(['active', 'archived']);
    expect(TASK_STATUSES).toEqual(['todo', 'in_progress', 'in_review', 'done', 'cancelled']);
    expect(TASK_PRIORITIES).toEqual(['low', 'medium', 'high', 'urgent']);
    expect(AI_TOOL_CATEGORIES).toEqual(['ide', 'coding_assistant', 'agent_platform', 'terminal', 'research', 'design', 'other']);
    expect(KNOWLEDGE_CATEGORIES).toEqual([
      'product_requirements', 'technical_specification', 'architecture', 'adr', 'api_documentation',
      'coding_rules', 'ai_instructions', 'prompt', 'notes', 'other',
    ]);
  });

  it('constants are frozen', () => {
    for (const list of [PROJECT_STATUSES, TASK_STATUSES, TASK_PRIORITIES, AI_TOOL_CATEGORIES, KNOWLEDGE_CATEGORIES]) {
      expect(Object.isFrozen(list)).toBe(true);
    }
  });

  it('rejects superseded values', () => {
    for (const legacy of ['backlog', 'in-progress', 'in-review', 'blocked']) {
      expect(ok(taskStatusSchema, legacy)).toBe(false);
    }
  });

  it('knowledge scope is derived from projectId', () => {
    expect(deriveKnowledgeScope(null)).toBe('global');
    expect(deriveKnowledgeScope('prj_1')).toBe('project');
  });
});
