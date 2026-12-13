import { z } from 'zod';

/**
 * Domain enums (contract §6). Single source for frontend and backend: never
 * duplicate these string literals elsewhere. Order is significant where the
 * contract relies on it (e.g. `tasksByStatus`, G-13; priority sorting, G-02).
 */

export const PROJECT_STATUSES = Object.freeze(['active', 'archived']);
export const projectStatusSchema = z.enum(PROJECT_STATUSES);

export const TASK_STATUSES = Object.freeze(['todo', 'in_progress', 'in_review', 'done', 'cancelled']);
export const taskStatusSchema = z.enum(TASK_STATUSES);

/** Ascending order: `low` < `medium` < `high` < `urgent`. */
export const TASK_PRIORITIES = Object.freeze(['low', 'medium', 'high', 'urgent']);
export const taskPrioritySchema = z.enum(TASK_PRIORITIES);

export const AI_TOOL_CATEGORIES = Object.freeze([
  'ide',
  'coding_assistant',
  'agent_platform',
  'terminal',
  'research',
  'design',
  'other',
]);
export const aiToolCategorySchema = z.enum(AI_TOOL_CATEGORIES);

export const KNOWLEDGE_CATEGORIES = Object.freeze([
  'product_requirements',
  'technical_specification',
  'architecture',
  'adr',
  'api_documentation',
  'coding_rules',
  'ai_instructions',
  'prompt',
  'notes',
  'other',
]);
export const knowledgeCategorySchema = z.enum(KNOWLEDGE_CATEGORIES);

/**
 * Knowledge scope is derived from `projectId` (contract §6): never stored or
 * accepted from clients independently.
 */
export const KNOWLEDGE_SCOPES = Object.freeze(['global', 'project']);
export const knowledgeScopeSchema = z.enum(KNOWLEDGE_SCOPES);

export function deriveKnowledgeScope(projectId) {
  return projectId === null || projectId === undefined ? 'global' : 'project';
}
