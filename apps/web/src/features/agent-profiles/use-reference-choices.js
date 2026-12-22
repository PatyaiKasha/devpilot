import { listAll } from '../../api/index.js';
import { useApiResource } from '../../hooks/use-api-resource.js';
import { listAiModels, listAllAiProviders } from '../ai-models/ai-catalog-api.js';
import { listAiTools } from '../ai-tools/ai-tools-api.js';
import { listKnowledgeDocuments } from '../knowledge/knowledge-api.js';
import { useProjectChoices } from '../projects/use-project-choices.js';

async function loadCatalog(signal) {
  const [tools, models, providers, documents] = await Promise.all([
    listAll(listAiTools, { sortBy: 'name', sortOrder: 'asc' }, { signal }),
    listAll(listAiModels, { sortBy: 'name', sortOrder: 'asc' }, { signal }),
    listAllAiProviders({ signal }),
    listAll(listKnowledgeDocuments, { sortBy: 'title', sortOrder: 'asc' }, { signal }),
  ]);
  return { tools, models, providers, documents };
}

const EMPTY = { tools: [], models: [], providers: [], documents: [] };

const byId = (items) => new Map(items.map((item) => [item.id, item]));

/**
 * What a profile can reference (contract §7.6): every AI tool, AI model,
 * project and knowledge document, by name, and every provider, to name the
 * models'. Archived documents are not listed; archived projects are, to name
 * stored references (G-08).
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
