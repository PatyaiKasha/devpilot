// Seed registry, in run order. Each slice adds its module here
// (S1 projects, S2 tasks, S3 AI registry, S4 knowledge, S5 agent profiles),
// following the rules in ./runner.js.
import { projectsSeed } from './projects.js';
import { tasksSeed } from './tasks.js';

// Tasks reference the sample projects, so they run after them.
export const seeds = [projectsSeed, tasksSeed];
