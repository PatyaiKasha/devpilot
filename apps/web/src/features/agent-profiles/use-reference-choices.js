import { PAGINATION } from '@devpilot/contracts';

import { useApiResource } from '../../hooks/use-api-resource.js';
import { listAiModels, listAiProviders, PROVIDERS_QUERY } from '../ai-models/ai-catalog-api.js';
import { listAiTools } from '../ai-tools/ai-tools-api.js';
import { listKnowledgeDocuments } from '../knowledge/knowledge-api.js';
import { useProjectChoices } from '../projects/use-project-choices.js';

const page = (sortBy) => ({ page: 1, pageSize: PAGINATION.MAX_PAGE_SIZE, sortBy, sortOrder: 'asc' });

async function loadCatalog(signal) {
  const [tools, models, providers, documents] = await Promise.all([
    listAiTools(page('name'), { signal }),
    listAiModels(page('name'), { signal }),
    listAiProviders(PROVIDERS_QUERY, { signal }),
    listKnowledgeDocuments(page('title'), { signal }),
  ]);
  return { tools: tools.data, models: models.data, providers: providers.data, documents: documents.data };
}

const EMPTY = { tools: [], models: [], providers: [], documents: [] };

const byId = (items) => new Map(items.map((item) => [item.id, item]));

/**
 * What a profile can reference (contract §7.6): AI tools, AI models (with
 * their providers' names), projects and knowledge documents, one page of the
 * largest size each (contract §4), by name. Archived documents are not
 * listed; archived projects are, to name stored references (G-08). A stored
 * reference past that page shows without its name.
 *
 * Returns `{ status, error, reload, tools, models, providers, projects,
 * documents, toolsById, modelsById, providersById, projectsById,
 * documentsById }`. `enabled = false` waits.
 */
export function useReferenceChoices({ enabled = true } = {}) {
  const catalog = useApiResource(enabled ? 'agent-profile-references' : null, loadCatalog);
  const projects = useProjectChoices({ enabled });
  const data = catalog.status === 'success' ? catalog.data : EMPTY;

  const statuses = [catalog.status, projects.status];
  const status = statuses.includes('error') ? 'error' : statuses.includes('loading') ? 'loading' : 'success';

  return {
    status,
    error: catalog.error ?? projects.error,
    reload() {
      if (catalog.status === 'error') catalog.reload();
      if (projects.status === 'error') projects.reload();
    },
    ...data,
    projects: projects.projects,
    toolsById: byId(data.tools),
    modelsById: byId(data.models),
    providersById: byId(data.providers),
    projectsById: projects.byId,
    documentsById: byId(data.documents),
  };
}

/** The IDs a new profile (or a template copy) may reference, as Sets (G-08: no archived ones). */
export function availableReferenceIds(choices) {
  return {
    toolIds: new Set(choices.tools.map((tool) => tool.id)),
    modelIds: new Set(choices.models.map((model) => model.id)),
    projectIds: new Set(choices.projects.filter((project) => project.status === 'active').map((project) => project.id)),
    knowledgeDocumentIds: new Set(choices.documents.map((document) => document.id)),
  };
}
