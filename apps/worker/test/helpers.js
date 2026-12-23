import { execFileSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

import { getTestDatabaseUrl } from '@devpilot/database/testing';

export const TEST_DATABASE_URL = getTestDatabaseUrl();
export const silentLogger = { info() {}, warn() {}, error() {} };

export const git = (folder, ...args) =>
  execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.com', ...args], { cwd: folder, encoding: 'utf8' });

/** The same for every fake CLI: what to do is in the JSON file next to it. */
const FAKE_LAUNCHER = `
const { readFileSync } = require('node:fs');
const { module: url, options } = JSON.parse(readFileSync(__filename + '.json', 'utf8'));
import(url).then((fake) => fake.runFakeClaude(options));`;

/** A temporary folder with a clean project, `root/app`, and a place for fake CLIs outside the root. */
export function createWorkspace() {
  const base = realpathSync(mkdtempSync(path.join(tmpdir(), 'devpilot-worker-')));
  const root = path.join(base, 'root');
  const project = path.join(root, 'app');
  mkdirSync(project, { recursive: true });
  git(project, 'init', '-q');
  writeFileSync(path.join(project, 'a.txt'), 'original\n');
  writeFileSync(path.join(project, '.gitignore'), 'ignored.txt\n');
  git(project, 'add', '.');
  git(project, 'commit', '-qm', 'base');
  const record = path.join(base, 'record.jsonl');
  let fakes = 0;
  return {
    base,
    root,
    project,
    /** Writes an executable that behaves like `options.scenario` of fake-claude.js. */
    fakeClaude(options) {
      const file = path.join(base, `claude-${(fakes += 1)}`);
      const data = { module: new URL('fake-claude.js', import.meta.url).href, options: { record, ...options } };
      writeFileSync(`${file}.json`, JSON.stringify(data));
      writeFileSync(file, `#!${process.execPath}\n${FAKE_LAUNCHER}\n`);
      chmodSync(file, 0o755);
      return file;
    },
    /** What the fake CLI wrote down about its starts. */
    records: () => (existsSync(record) ? readFileSync(record, 'utf8').trim().split('\n').map((line) => JSON.parse(line)) : []),
    remove: () => rmSync(base, { recursive: true, force: true }),
  };
}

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

/** Records in the `_test` database for one test file, all of `ownerId`. */
export function createFixtures(db, ownerId, workspace) {
  return {
    async cleanUp() {
      await db.agentExecution.deleteMany({ where: { ownerId } });
      await db.agentProfile.deleteMany({ where: { ownerId } });
      await db.project.deleteMany({ where: { ownerId } });
    },
    async createExecution(data = {}) {
      const profile = await db.agentProfile.create({ data: { ownerId, name: 'Writer', role: 'writer', instructions: 'Write well.' } });
      const project = await db.project.create({ data: { ownerId, name: 'App', localPath: workspace.project } });
      return db.agentExecution.create({
        data: {
          ownerId,
          agentProfileId: profile.id,
          agentProfileName: profile.name,
          projectId: project.id,
          projectName: project.name,
          prompt: 'Fix the typos.',
          timeoutSeconds: 60,
          inputSnapshot: {
            version: 1,
            profile: { name: 'Writer', role: 'writer', instructions: 'Write well.', capabilities: [] },
            project: { name: 'App', instructions: 'Use ESM.', localPath: workspace.project },
            knowledgeDocuments: [{ id: 'k1', title: 'Style', category: 'notes', content: 'Short sentences.' }],
            task: { title: 'Typos', description: null },
          },
          ...data,
        },
      });
    },
    /** What the API does for a cancel request of a started execution. */
    requestCancel: (id) => db.agentExecution.update({ where: { id }, data: { cancelRequestedAt: new Date() } }),
    read: (id) => db.agentExecution.findUnique({ where: { id }, include: { events: { orderBy: { sequence: 'asc' } } } }),
  };
}
