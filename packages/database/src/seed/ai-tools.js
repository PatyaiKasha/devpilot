// Sample AI tools (issue #33): common tools for local development and demos,
// one per AIToolCategory, one of them disabled. Each one is marked as a sample
// in its description. A registry entry is not a connection: no keys, no
// usage data, no integration state.
//
// Repeatable: a tool is created once, by its fixed ID, and never updated on
// later runs, so edits made in the app survive a re-seed.

/** Fixed IDs, so the seed is an upsert and tests can find the records. */
export const SAMPLE_AI_TOOL_IDS = Object.freeze({
  vsCode: '5a1e70e1-0000-4000-8000-000000000001',
  copilot: '5a1e70e1-0000-4000-8000-000000000002',
  claudeCode: '5a1e70e1-0000-4000-8000-000000000003',
  warp: '5a1e70e1-0000-4000-8000-000000000004',
  perplexity: '5a1e70e1-0000-4000-8000-000000000005',
  figma: '5a1e70e1-0000-4000-8000-000000000006',
  ollama: '5a1e70e1-0000-4000-8000-000000000007',
});

const sample = (text) => `Sample tool. ${text}`;

/** Editable fields, as the API would store them; `ownerId` is added at seed time. */
export const SAMPLE_AI_TOOLS = Object.freeze([
  {
    id: SAMPLE_AI_TOOL_IDS.vsCode,
    name: 'Visual Studio Code',
    description: sample('Code editor with an extension ecosystem.'),
    websiteUrl: 'https://code.visualstudio.com',
    category: 'ide',
    notes: null,
    isEnabled: true,
  },
  {
    id: SAMPLE_AI_TOOL_IDS.copilot,
    name: 'GitHub Copilot',
    description: sample('Code completion and chat inside the editor.'),
    websiteUrl: 'https://github.com/features/copilot',
    category: 'coding_assistant',
    notes: null,
    isEnabled: true,
  },
  {
    id: SAMPLE_AI_TOOL_IDS.claudeCode,
    name: 'Claude Code',
    description: sample('Agentic coding tool that works in the terminal and the IDE.'),
    websiteUrl: 'https://claude.com/claude-code',
    category: 'agent_platform',
    notes: 'Registry entry only: DevPilot does not run agents.',
    isEnabled: true,
  },
  {
    id: SAMPLE_AI_TOOL_IDS.warp,
    name: 'Warp',
    description: sample('Terminal with built-in AI command help.'),
    websiteUrl: 'https://www.warp.dev',
    category: 'terminal',
    notes: null,
    isEnabled: false,
  },
  {
    id: SAMPLE_AI_TOOL_IDS.perplexity,
    name: 'Perplexity',
    description: sample('Answer engine with cited web sources.'),
    websiteUrl: 'https://www.perplexity.ai',
    category: 'research',
    notes: null,
    isEnabled: true,
  },
  {
    id: SAMPLE_AI_TOOL_IDS.figma,
    name: 'Figma',
    description: sample('Interface design and prototyping.'),
    websiteUrl: 'https://www.figma.com',
    category: 'design',
    notes: null,
    isEnabled: true,
  },
  {
    id: SAMPLE_AI_TOOL_IDS.ollama,
    name: 'Ollama',
    description: sample('Runs open models locally.'),
    websiteUrl: 'https://ollama.com',
    category: 'other',
    notes: null,
    isEnabled: true,
  },
]);

export const aiToolsSeed = {
  name: 'ai-tools',
  async run(db, { ownerId }) {
    for (const tool of SAMPLE_AI_TOOLS) {
      await db.aiTool.upsert({
        where: { id: tool.id },
        create: { ...tool, ownerId },
        update: {},
      });
    }
  },
};
