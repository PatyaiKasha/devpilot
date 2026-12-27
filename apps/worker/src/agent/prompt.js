const section = (title, text) => (text?.trim() ? `# ${title}\n\n${text.trim()}` : null);
const joined = (parts) => parts.filter(Boolean).join('\n\n');

const CLOSED_FILES = 'Some files, such as those with secrets, are closed: do not look for a way around that.';
const NO_COMMANDS = 'You cannot run commands.';
const SUMMARY = 'End with a short summary of what you did.';

const EDITOR_RULES =
  `You work on one project, in the current folder. You can read, search, edit and create files there. ${NO_COMMANDS} ${CLOSED_FILES} ` +
  `The owner reviews and commits your changes. ${SUMMARY}`;
const READER_RULES =
  `You work on one project, in the current folder. You can read and search files there, but not change them. ${NO_COMMANDS} ${CLOSED_FILES} ` +
  'End with a short summary of what you found.';

const roleSection = ({ role, instructions }) => section('Your role', `${role}\n\n${instructions}`);
const projectSection = (project) => section(`Project: ${project.name}`, project.instructions);
const documentSections = (documents) => documents.map(({ title, content }) => section(`Reference document: ${title}`, content));

/**
 * The text the main agent receives on stdin, from the snapshot the API stored
 * when the execution was created (contract §8.10, "Input"). With added agents
 * its rules are in `buildAgents` instead.
 */
export function buildPrompt(snapshot, request) {
  const { profile, project, knowledgeDocuments, task, agents } = snapshot;
  return joined([
    agents ? null : EDITOR_RULES,
    roleSection(profile),
    projectSection(project),
    ...documentSections(knowledgeDocuments),
    task && section(`Task: ${task.title}`, task.description || 'No description.'),
    section('Request', request),
  ]);
}

const ORCHESTRATOR_RULES = [
  'You coordinate other agents that work on one project, in the current folder. You can read and search files there, but not change them: give that work to an agent that can edit.',
  'The description of each agent says what it is for and whether it can edit. Use only the agents you need.',
  'Start one agent at a time, and wait for its report before you start the next.',
  // In the text for the agent, not in a message before it: the CLI's model left such messages out.
  'The owner reads what you give to each agent. Begin that text with a line "Why: " and one or two sentences, in the language of the request, on why you start this agent now. Then write the work itself.',
  'The owner does not know names like agent_1. In your messages, call an agent by the name in its description.',
  'An agent knows its own role and the instructions of the project, but not the request, the task or what the others did. Tell it everything it needs to know.',
  'Nobody can run commands or tests, you included, so do not ask an agent for that.',
  CLOSED_FILES,
  'You cannot ask the owner anything during the run. If the goal is unclear, do not guess: stop and say what is missing.',
  'The owner reviews and commits the changes. End with a short summary of what was done and what was not. Also name the agents you did not use, with the reason, and every change that no other agent checked after it was made.',
].join('\n');

/**
 * What the CLI gets about the agents of an orchestrated run (ADR-008), for
 * `agentDefinitions`. An added agent sees neither the prompt of the main
 * agent nor the task, only this and the text it is started with.
 */
export const buildAgents = ({ project, agents }) => ({
  prompt: ORCHESTRATOR_RULES,
  agents: agents.map(({ profile, knowledgeDocuments, canEdit }) => ({
    canEdit,
    description: `${profile.name}: ${profile.role}. ${canEdit ? 'Can edit files.' : 'Read only.'}`,
    prompt: joined([canEdit ? EDITOR_RULES : READER_RULES, roleSection(profile), projectSection(project), ...documentSections(knowledgeDocuments)]),
  })),
});
