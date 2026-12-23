// Sample projects (issue #19): starter records for local development and
// demos. Each one is marked as a sample in its description.
//
// Repeatable: a project is created once, by its fixed ID, and never updated
// on later runs, so edits made in the app survive a re-seed.

const ARCHIVED_AT = new Date('2026-12-01T09:00:00.000Z');

/** Fixed IDs, so the seed is an upsert and tests can find the records. */
export const SAMPLE_PROJECT_IDS = Object.freeze({
  devpilot: '5a1e0000-0000-4000-8000-000000000001',
  recipeBox: '5a1e0000-0000-4000-8000-000000000002',
  cliToolkit: '5a1e0000-0000-4000-8000-000000000003',
  legacyBlog: '5a1e0000-0000-4000-8000-000000000004',
});

/** Editable fields plus lifecycle; `ownerId` is added at seed time. */
export const SAMPLE_PROJECTS = Object.freeze([
  {
    id: SAMPLE_PROJECT_IDS.devpilot,
    name: 'DevPilot',
    description: 'Sample project. A personal AI development workspace.',
    techStack: ['Next.js', 'React', 'Fastify', 'PostgreSQL'],
    repositoryUrl: 'https://github.com/example/devpilot',
    localPath: null,
    instructions: 'Sample project context. JavaScript ESM only; one pull request per issue.',
    status: 'active',
    archivedAt: null,
  },
  {
    id: SAMPLE_PROJECT_IDS.recipeBox,
    name: 'Recipe Box',
    description: 'Sample project. A small web app for saving and tagging recipes.',
    techStack: ['React', 'Node.js', 'SQLite'],
    repositoryUrl: null,
    localPath: null,
    instructions: null,
    status: 'active',
    archivedAt: null,
  },
  {
    id: SAMPLE_PROJECT_IDS.cliToolkit,
    name: 'CLI Toolkit',
    description: 'Sample project. Command-line helpers for everyday development chores.',
    techStack: ['Node.js'],
    repositoryUrl: 'https://github.com/example/cli-toolkit',
    localPath: null,
    instructions: null,
    status: 'active',
    archivedAt: null,
  },
  {
    id: SAMPLE_PROJECT_IDS.legacyBlog,
    name: 'Legacy Blog',
    description: 'Sample project. An archived personal blog, kept for reference.',
    techStack: [],
    repositoryUrl: null,
    localPath: null,
    instructions: null,
    status: 'archived',
    archivedAt: ARCHIVED_AT,
  },
]);

export const projectsSeed = {
  name: 'projects',
  async run(db, { ownerId }) {
    for (const project of SAMPLE_PROJECTS) {
      await db.project.upsert({
        where: { id: project.id },
        create: { ...project, ownerId },
        update: {},
      });
    }
  },
};
