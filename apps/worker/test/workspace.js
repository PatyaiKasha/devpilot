// Temporary projects and fake CLIs. Used by the worker's tests and by the E2E
// journey of the web application (e2e/runs.spec.js); needs no database.
import { execFileSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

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
  const suggestionRecord = path.join(base, 'suggestions.jsonl');
  const readRecord = (file) => (existsSync(file) ? readFileSync(file, 'utf8').trim().split('\n').map((line) => JSON.parse(line)) : []);
  let fakes = 0;
  return {
    base,
    root,
    project,
    /** Writes an executable that behaves like `options.scenario` of fake-claude.js. */
    fakeClaude(options) {
      const file = path.join(base, `claude-${(fakes += 1)}`);
      const data = { module: new URL('fake-claude.js', import.meta.url).href, options: { record, suggestionRecord, ...options } };
      writeFileSync(`${file}.json`, JSON.stringify(data));
      writeFileSync(file, `#!${process.execPath}\n${FAKE_LAUNCHER}\n`);
      chmodSync(file, 0o755);
      return file;
    },
    /** What the fake CLI wrote down about its starts as an agent. */
    records: () => readRecord(record),
    /** The same for its calls for a commit message. */
    suggestionCalls: () => readRecord(suggestionRecord),
    remove: () => rmSync(base, { recursive: true, force: true }),
  };
}
