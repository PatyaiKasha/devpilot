// Starter agent profiles (issue #45, ROADMAP S6): Architect, Planner,
// Developer, Code Reviewer, QA Engineer and Researcher, and the Orchestrator
// of runs with added agents (issue #231, ADR-008). They are saved
// configurations to start from, never running agents: `isEnabled` only means
// "selectable". Each one is marked as a sample in its description.
//
// References point at other samples: the preferred tool and model, active
// sample projects and non-archived sample documents (contract §7.6, G-08).
//
// Repeatable: a profile is created once, by its fixed ID, with its project
// and document references, and never updated on later runs, so edits made in
// the app survive a re-seed. Runs after the seeds it references.
import { SAMPLE_AI_MODEL_IDS } from './ai-models.js';
import { SAMPLE_AI_TOOL_IDS } from './ai-tools.js';
import { SAMPLE_KNOWLEDGE_DOCUMENT_IDS } from './knowledge.js';
import { SAMPLE_PROJECT_IDS } from './projects.js';

/** Fixed IDs, so the seed is an upsert and tests can find the records. */
export const SAMPLE_AGENT_PROFILE_IDS = Object.freeze({
  architect: '5a1ea6e0-0000-4000-8000-000000000001',
  planner: '5a1ea6e0-0000-4000-8000-000000000002',
  developer: '5a1ea6e0-0000-4000-8000-000000000003',
  codeReviewer: '5a1ea6e0-0000-4000-8000-000000000004',
  qaEngineer: '5a1ea6e0-0000-4000-8000-000000000005',
  researcher: '5a1ea6e0-0000-4000-8000-000000000006',
  orchestrator: '5a1ea6e0-0000-4000-8000-000000000007',
});

const sample = (text) => `Sample profile. ${text}`;

/**
 * Editable fields, as the API would store them; `ownerId` is added at seed
 * time. `projectIds` and `knowledgeDocumentIds` become join-table rows.
 */
export const SAMPLE_AGENT_PROFILES = Object.freeze([
  {
    id: SAMPLE_AGENT_PROFILE_IDS.architect,
    name: 'Architect',
    description: sample('Designs module boundaries and records architecture decisions.'),
    role: 'architect',
    instructions:
      'Propose a design before any code: modules, data flow and API boundaries. Name the trade-offs, prefer the simplest design that meets the requirements, and write each accepted decision as an ADR.',
    preferredToolId: SAMPLE_AI_TOOL_IDS.claudeCode,
    preferredModelId: SAMPLE_AI_MODEL_IDS.claudeOpus,
    capabilities: ['architecture', 'documentation'],
    projectIds: [SAMPLE_PROJECT_IDS.devpilot],
    knowledgeDocumentIds: [SAMPLE_KNOWLEDGE_DOCUMENT_IDS.devpilotArchitecture, SAMPLE_KNOWLEDGE_DOCUMENT_IDS.devpilotAdr],
    isEnabled: true,
  },
  {
    id: SAMPLE_AGENT_PROFILE_IDS.planner,
    name: 'Planner',
    description: sample('Breaks a goal into small issues with acceptance criteria.'),
    role: 'planner',
    instructions:
      'Split the goal into issues that each fit one pull request. Give every issue a clear outcome, acceptance criteria and its dependencies, in the order they can be built.',
    preferredToolId: null,
    preferredModelId: SAMPLE_AI_MODEL_IDS.claudeSonnet,
    capabilities: ['planning'],
    projectIds: [SAMPLE_PROJECT_IDS.devpilot, SAMPLE_PROJECT_IDS.recipeBox],
    knowledgeDocumentIds: [SAMPLE_KNOWLEDGE_DOCUMENT_IDS.recipeRequirements],
    isEnabled: true,
  },
  {
    id: SAMPLE_AGENT_PROFILE_IDS.developer,
    name: 'Developer',
    description: sample('Implements one issue at a time, with tests.'),
    role: 'developer',
    instructions:
      'Implement the issue as described, following the project coding rules. Keep the change small, add tests that fail without it, and explain anything left undone.',
    preferredToolId: SAMPLE_AI_TOOL_IDS.claudeCode,
    preferredModelId: SAMPLE_AI_MODEL_IDS.claudeSonnet,
    capabilities: ['coding', 'testing'],
    projectIds: [SAMPLE_PROJECT_IDS.devpilot, SAMPLE_PROJECT_IDS.cliToolkit],
    knowledgeDocumentIds: [SAMPLE_KNOWLEDGE_DOCUMENT_IDS.codingRules, SAMPLE_KNOWLEDGE_DOCUMENT_IDS.cliSpecification],
    isEnabled: true,
  },
  {
    id: SAMPLE_AGENT_PROFILE_IDS.codeReviewer,
    name: 'Code Reviewer',
    description: sample('Reviews changes for correctness and maintainability.'),
    role: 'reviewer',
    instructions:
      'Review the proposed changes. Check correctness first, then tests, then readability. Name the file and line for every finding and say how severe it is.',
    preferredToolId: SAMPLE_AI_TOOL_IDS.copilot,
    preferredModelId: SAMPLE_AI_MODEL_IDS.claudeOpus,
    capabilities: ['code_review', 'testing'],
    projectIds: [],
    knowledgeDocumentIds: [SAMPLE_KNOWLEDGE_DOCUMENT_IDS.reviewInstructions, SAMPLE_KNOWLEDGE_DOCUMENT_IDS.codingRules],
    isEnabled: true,
  },
  {
    id: SAMPLE_AGENT_PROFILE_IDS.qaEngineer,
    name: 'QA Engineer',
    description: sample('Writes test plans and end-to-end scenarios.'),
    role: 'qa',
    instructions:
      'From the acceptance criteria, write a test plan: happy paths, validation errors, empty and error states, and one end-to-end journey. Report each defect with the steps to reproduce it.',
    preferredToolId: null,
    preferredModelId: SAMPLE_AI_MODEL_IDS.claudeHaiku,
    capabilities: ['testing'],
    projectIds: [SAMPLE_PROJECT_IDS.recipeBox],
    knowledgeDocumentIds: [],
    isEnabled: true,
  },
  {
    id: SAMPLE_AGENT_PROFILE_IDS.researcher,
    name: 'Researcher',
    description: sample('Compares libraries and approaches, with sources. Disabled until needed.'),
    role: 'researcher',
    instructions:
      'Answer the question with sources. Compare at most three options in a table, recommend one and say what would change the recommendation.',
    preferredToolId: SAMPLE_AI_TOOL_IDS.perplexity,
    preferredModelId: null,
    capabilities: ['research'],
    projectIds: [],
    knowledgeDocumentIds: [SAMPLE_KNOWLEDGE_DOCUMENT_IDS.readingNotes],
    isEnabled: false,
  },
  {
    id: SAMPLE_AGENT_PROFILE_IDS.orchestrator,
    name: 'Orchestrator',
    description: sample('Plans the work and gives it to the other agents of the run.'),
    role: 'orchestrator',
    instructions:
      'Split the goal into steps and give each one to the agent whose role fits it. Say exactly what to change and what done means, and pass on what the earlier steps found. Have every change checked by an agent that did not make it, and send problems back to be fixed.',
    preferredToolId: SAMPLE_AI_TOOL_IDS.claudeCode,
    preferredModelId: null,
    capabilities: ['planning'],
    projectIds: [],
    knowledgeDocumentIds: [],
    isEnabled: true,
  },
]);

export const agentProfilesSeed = {
  name: 'agent-profiles',
  async run(db, { ownerId }) {
    for (const { projectIds, knowledgeDocumentIds, ...profile } of SAMPLE_AGENT_PROFILES) {
      await db.agentProfile.upsert({
        where: { id: profile.id },
        create: {
          ...profile,
          ownerId,
          projects: { create: projectIds.map((projectId) => ({ projectId })) },
          knowledgeDocuments: { create: knowledgeDocumentIds.map((knowledgeDocumentId) => ({ knowledgeDocumentId })) },
        },
        update: {},
      });
    }
  },
};
