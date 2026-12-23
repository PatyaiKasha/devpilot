const section = (title, text) => (text?.trim() ? `# ${title}\n\n${text.trim()}` : null);

/**
 * The text the agent receives on stdin, from the snapshot the API stored when
 * the execution was created (contract §8.10, "Input").
 */
export function buildPrompt(snapshot, request) {
  const { profile, project, knowledgeDocuments, task } = snapshot;
  return [
    'You work on one project, in the current folder. You can read, search, edit and create files there. ' +
      'You cannot run commands. Some files, such as those with secrets, are closed: do not look for a way around that. ' +
      'The owner reviews and commits your changes. End with a short summary of what you did.',
    section('Your role', `${profile.role}\n\n${profile.instructions}`),
    section(`Project: ${project.name}`, project.instructions),
    ...knowledgeDocuments.map(({ title, content }) => section(`Reference document: ${title}`, content)),
    task && section(`Task: ${task.title}`, task.description || 'No description.'),
    section('Request', request),
  ]
    .filter(Boolean)
    .join('\n\n');
}
