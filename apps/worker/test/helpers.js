import { readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { setTimeout as sleep } from 'node:timers/promises';

import { getTestDatabaseUrl } from '@devpilot/database/testing';

export { createWorkspace, git } from './workspace.js';

export const TEST_DATABASE_URL = getTestDatabaseUrl();
export const silentLogger = { info() {}, warn() {}, error() {} };

export function isAlive(pid) {
  try {
    return !/\) Z /.test(readFileSync(`/proc/${pid}/stat`, 'utf8'));
  } catch {
    return false;
  }
}

export async function waitFor(check, timeoutMs = 15_000) {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const value = await check();
    if (value) return value;
    if (Date.now() > deadline) throw new Error(`Timed out waiting for ${check}`);
    await sleep(20);
  }
}

/** Files with agents in the temporary folder that belong to the execution. */
export const agentsFilesOf = (executionId) => readdirSync(tmpdir()).filter((name) => name.includes(executionId));

/** The snapshot of a run with an agent that can edit, `p1`, and a read-only one, `p2` (ADR-008). */
export const withAgents = (inputSnapshot) => ({
  ...inputSnapshot,
  version: 2,
  agents: [
    {
      agentProfileId: 'p1', canEdit: true,
      profile: { name: 'Explore', role: 'developer', instructions: 'Build it.', capabilities: [] },
      knowledgeDocuments: [{ id: 'k2', title: 'Rules', category: 'notes', content: 'Small steps.' }],
    },
    {
      agentProfileId: 'p2', canEdit: false,
      profile: { name: 'Critic', role: 'reviewer', instructions: 'Check it.', capabilities: [] },
      knowledgeDocuments: [],
    },
  ],
});

/** Records in the `_test` database for one test file, all of `ownerId`. */
export function createFixtures(db, ownerId, workspace) {
  return {
    async cleanUp() {
      await db.agentExecution.deleteMany({ where: { ownerId } });
      await db.agentProfile.deleteMany({ where: { ownerId } });
      await db.project.deleteMany({ where: { ownerId } });
    },
    /** `isOrchestrated`: with the agents of `withAgents`. */
    async createExecution({ isOrchestrated = false, ...data } = {}) {
      const profile = await db.agentProfile.create({ data: { ownerId, name: 'Writer', role: 'writer', instructions: 'Write well.' } });
      const project = await db.project.create({ data: { ownerId, name: 'App', localPath: workspace.project } });
      const inputSnapshot = {
        version: 1,
        profile: { name: 'Writer', role: 'writer', instructions: 'Write well.', capabilities: [] },
        project: { name: 'App', instructions: 'Use ESM.', localPath: workspace.project },
        knowledgeDocuments: [{ id: 'k1', title: 'Style', category: 'notes', content: 'Short sentences.' }],
        task: { title: 'Typos', description: null },
      };
      return db.agentExecution.create({
        data: {
          ownerId,
          agentProfileId: profile.id,
          agentProfileName: profile.name,
          projectId: project.id,
          projectName: project.name,
          prompt: 'Fix the typos.',
          timeoutSeconds: 60,
          inputSnapshot: isOrchestrated ? withAgents(inputSnapshot) : inputSnapshot,
          ...data,
        },
      });
    },
    /** What the API does for a cancel request of a started execution. */
    requestCancel: (id) => db.agentExecution.update({ where: { id }, data: { cancelRequestedAt: new Date() } }),
    read: (id) => db.agentExecution.findUnique({ where: { id }, include: { events: { orderBy: { sequence: 'asc' } } } }),
  };
}
