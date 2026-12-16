// How knowledge categories and scopes are shown. The values come from the
// contract enum (contract §6); only the words live here.
import { KNOWLEDGE_CATEGORIES } from '@devpilot/contracts';

const CATEGORY_LABELS = {
  product_requirements: 'Product requirements',
  technical_specification: 'Technical specification',
  architecture: 'Architecture',
  adr: 'ADR',
  api_documentation: 'API documentation',
  coding_rules: 'Coding rules',
  ai_instructions: 'AI instructions',
  prompt: 'Prompt',
  notes: 'Notes',
  other: 'Other',
};

/** `[{ value, label }]` in contract order. */
export const KNOWLEDGE_CATEGORY_OPTIONS = Object.freeze(
  KNOWLEDGE_CATEGORIES.map((value) => ({ value, label: CATEGORY_LABELS[value] })),
);

export function categoryLabel(category) {
  return CATEGORY_LABELS[category] ?? category;
}

/**
 * Where a document belongs, in words: "Global", the project's name (with
 * "(archived)"), or "Unknown project" when its project is not among `project`.
 */
export function scopeLabel(document, project) {
  if (document.projectId === null) return 'Global';
  if (!project) return 'Unknown project';
  return project.status === 'archived' ? `${project.name} (archived)` : project.name;
}

/** The list a document is shown in: its project's Knowledge tab, or the Knowledge Hub. */
export function documentListHref(document) {
  return document.projectId === null
    ? { pathname: '/knowledge' }
    : { pathname: '/projects/[projectId]/knowledge', query: { projectId: document.projectId } };
}

/** A document's own page. */
export function documentHref(document) {
  return { pathname: '/knowledge/[documentId]', query: { documentId: document.id } };
}
