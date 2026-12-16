// Sample tasks (issue #24): starter records for local development and demos,
// spread over the sample projects, global tasks and every status. Each one is
// marked as a sample in its description.
//
// Repeatable: a task is created once, by its fixed ID, and never updated on
// later runs, so edits made in the app survive a re-seed. Runs after the
// projects seed (the project IDs must exist).
import { SAMPLE_PROJECT_IDS } from './projects.js';

/** Fixed IDs, so the seed is an upsert and tests can find the records. */
export const SAMPLE_TASK_IDS = Object.freeze({
  defineContracts: '5a1e7a50-0000-4000-8000-000000000001',
  tasksTable: '5a1e7a50-0000-4000-8000-000000000002',
  tasksScreens: '5a1e7a50-0000-4000-8000-000000000003',
  reviewRoadmap: '5a1e7a50-0000-4000-8000-000000000004',
  dropOldSpike: '5a1e7a50-0000-4000-8000-000000000005',
  recipeTags: '5a1e7a50-0000-4000-8000-000000000006',
  recipeImport: '5a1e7a50-0000-4000-8000-000000000007',
  cliRelease: '5a1e7a50-0000-4000-8000-000000000008',
  blogExport: '5a1e7a50-0000-4000-8000-000000000009',
  readingList: '5a1e7a50-0000-4000-8000-00000000000a',
  updateTooling: '5a1e7a50-0000-4000-8000-00000000000b',
});

const sample = (text) => `Sample task. ${text}`;

/**
 * Editable fields plus status, position and lifecycle, as the API would
 * store them (`dueDate` date-only). `position` follows G-12 within each
 * scope: 1000, 2000, … per project and for global tasks.
 */
export const SAMPLE_TASKS = Object.freeze([
  {
    id: SAMPLE_TASK_IDS.defineContracts,
    projectId: SAMPLE_PROJECT_IDS.devpilot,
    title: 'Define the Tasks API contract',
    description: sample('Schemas for the task DTO, inputs and list query.'),
    status: 'done',
    priority: 'high',
    dueDate: '2026-12-15',
    labels: ['backend', 'contracts'],
    position: 1000,
    archivedAt: null,
  },
  {
    id: SAMPLE_TASK_IDS.tasksTable,
    projectId: SAMPLE_PROJECT_IDS.devpilot,
    title: 'Add the tasks table',
    description: sample('Migration, constraints and indexes.'),
    status: 'in_review',
    priority: 'high',
    dueDate: '2026-12-18',
    labels: ['database'],
    position: 2000,
    archivedAt: null,
  },
  {
    id: SAMPLE_TASK_IDS.tasksScreens,
    projectId: SAMPLE_PROJECT_IDS.devpilot,
    title: 'Build the Tasks screens',
    description: sample('List with filters, create and edit, inline status.'),
    status: 'in_progress',
    priority: 'urgent',
    dueDate: '2026-12-22',
    labels: ['frontend'],
    position: 3000,
    archivedAt: null,
  },
  {
    id: SAMPLE_TASK_IDS.reviewRoadmap,
    projectId: SAMPLE_PROJECT_IDS.devpilot,
    title: 'Review the roadmap after S2',
    description: sample('No due date and no labels.'),
    status: 'todo',
    priority: 'low',
    dueDate: null,
    labels: [],
    position: 4000,
    archivedAt: null,
  },
  {
    id: SAMPLE_TASK_IDS.dropOldSpike,
    projectId: SAMPLE_PROJECT_IDS.devpilot,
    title: 'Try a drag-and-drop board',
    description: sample('Out of scope for the MVP; archived.'),
    status: 'cancelled',
    priority: 'low',
    dueDate: null,
    labels: ['spike'],
    position: 5000,
    archivedAt: new Date('2026-12-10T09:00:00.000Z'),
  },
  {
    id: SAMPLE_TASK_IDS.recipeTags,
    projectId: SAMPLE_PROJECT_IDS.recipeBox,
    title: 'Filter recipes by tag',
    description: sample('A tag filter on the recipe list.'),
    status: 'todo',
    priority: 'medium',
    dueDate: '2027-01-15',
    labels: ['frontend'],
    position: 1000,
    archivedAt: null,
  },
  {
    id: SAMPLE_TASK_IDS.recipeImport,
    projectId: SAMPLE_PROJECT_IDS.recipeBox,
    title: 'Import recipes from a URL',
    description: sample('Dropped: too many site formats.'),
    status: 'cancelled',
    priority: 'medium',
    dueDate: null,
    labels: [],
    position: 2000,
    archivedAt: null,
  },
  {
    id: SAMPLE_TASK_IDS.cliRelease,
    projectId: SAMPLE_PROJECT_IDS.cliToolkit,
    title: 'Publish version 1.0',
    description: sample('Changelog, tag and release notes.'),
    status: 'in_progress',
    priority: 'high',
    dueDate: '2026-12-31',
    labels: ['release'],
    position: 1000,
    archivedAt: null,
  },
  {
    id: SAMPLE_TASK_IDS.blogExport,
    projectId: SAMPLE_PROJECT_IDS.legacyBlog,
    title: 'Export the posts to Markdown',
    description: sample('Done before the project was archived.'),
    status: 'done',
    priority: 'medium',
    dueDate: '2026-11-20',
    labels: [],
    position: 1000,
    archivedAt: null,
  },
  {
    id: SAMPLE_TASK_IDS.readingList,
    projectId: null,
    title: 'Read the PostgreSQL 17 release notes',
    description: sample('A global task, not tied to a project.'),
    status: 'todo',
    priority: 'low',
    dueDate: null,
    labels: ['learning'],
    position: 1000,
    archivedAt: null,
  },
  {
    id: SAMPLE_TASK_IDS.updateTooling,
    projectId: null,
    title: 'Update the local Node.js and pnpm',
    description: sample('A finished global task.'),
    status: 'done',
    priority: 'medium',
    dueDate: '2026-12-12',
    labels: ['tooling'],
    position: 2000,
    archivedAt: null,
  },
]);

/** A date-only value as the UTC midnight Prisma stores in a DATE column. */
const toDateColumn = (date) => (date === null ? null : new Date(`${date}T00:00:00.000Z`));

export const tasksSeed = {
  name: 'tasks',
  async run(db, { ownerId }) {
    for (const task of SAMPLE_TASKS) {
      await db.task.upsert({
        where: { id: task.id },
        create: { ...task, dueDate: toDateColumn(task.dueDate), ownerId },
        update: {},
      });
    }
  },
};
