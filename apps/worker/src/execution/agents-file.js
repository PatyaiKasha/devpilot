// The file that tells the CLI about the agents of an orchestrated run
// (ADR-008). It holds instructions and documents of the owner, and an argument
// is too small for it, so it lies in a private folder outside the project for
// as long as the CLI runs.
import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

const prefix = (executionId) => `devpilot-agents-${executionId}-`;

/** Removes what a run left behind; after a crash the next worker does it. */
export async function removeAgentsFiles(executionId) {
  const names = (await readdir(tmpdir())).filter((name) => name.startsWith(prefix(executionId)));
  for (const name of names) await rm(path.join(tmpdir(), name), { recursive: true, force: true });
}

/** Writes the file (`mkdtemp` makes a folder only this user can open) and returns its path. */
export async function writeAgentsFile(executionId, definitions) {
  const folder = await mkdtemp(path.join(tmpdir(), prefix(executionId)));
  const file = path.join(folder, 'agents.json');
  await writeFile(file, JSON.stringify(definitions), { mode: 0o600 });
  return file;
}
