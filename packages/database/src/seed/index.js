// Seed registry, in run order. Each slice adds its module here
// (S1 projects, S2 tasks, S4 AI catalogs, S5 knowledge, S6 agent profiles),
// following the rules in ./runner.js.
import { agentProfilesSeed } from './agent-profiles.js';
import { aiModelsSeed, aiProvidersSeed } from './ai-models.js';
import { aiToolsSeed } from './ai-tools.js';
import { knowledgeDocumentsSeed } from './knowledge.js';
import { projectsSeed } from './projects.js';
import { tasksSeed } from './tasks.js';

// Tasks and knowledge documents reference the sample projects, models
// reference the sample providers, and agent profiles reference tools, models,
// projects and documents, so each runs after what it references.
export const seeds = [
  projectsSeed,
  tasksSeed,
  aiToolsSeed,
  aiProvidersSeed,
  aiModelsSeed,
  knowledgeDocumentsSeed,
  agentProfilesSeed,
];
