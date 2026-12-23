// Finds and stops every process of a run (docs/research/claude-code-cli-probe.md,
// "Stopping"): killing the CLI alone, or its process group, leaves commands
// behind. Linux only: it reads /proc.
import { readdirSync, readFileSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';

/** Set in the environment of the CLI, and inherited by everything it starts. */
export const RUN_MARKER = 'DEVPILOT_EXECUTION_ID';

const KILL_DEADLINE_MS = 5000;

/** `{ pid, parent, startTime }`, or null for a process that is gone or a zombie. */
function readProcess(pid) {
  try {
    const stat = readFileSync(`/proc/${pid}/stat`, 'utf8');
    // The second field is the name in parentheses, which may contain spaces.
    const fields = stat.slice(stat.lastIndexOf(')') + 2).split(' ');
    return fields[0] === 'Z' || fields[0] === 'X' ? null : { pid, parent: Number(fields[1]), startTime: fields[19] };
  } catch {
    return null;
  }
}

function hasMarker(pid, executionId) {
  try {
    return readFileSync(`/proc/${pid}/environ`, 'latin1').split('\0').includes(`${RUN_MARKER}=${executionId}`);
  } catch {
    return false; // gone, or another user's
  }
}

/** The start time tells a process from a later one with the same number. */
const isSame = ({ pid, startTime }) => readProcess(pid)?.startTime === startTime;

/** The running processes with the marker of this execution, and all descendants of them and of `rootPid`. */
export function findRunProcesses(executionId, rootPid) {
  const all = readdirSync('/proc').filter((name) => /^\d+$/.test(name)).map((name) => readProcess(Number(name))).filter(Boolean);
  const found = new Map(
    all.filter(({ pid }) => pid === rootPid || hasMarker(pid, executionId)).map((item) => [item.pid, item]),
  );
  let size;
  do {
    size = found.size;
    for (const item of all) if (found.has(item.parent)) found.set(item.pid, item);
  } while (found.size > size);
  return [...found.values()];
}

/**
 * Kills what is left of a run: the processes listed earlier (`known`) and any
 * found now. Returns when none is left; throws if one survives.
 */
export async function killRunProcesses(executionId, { rootPid, known = [] } = {}) {
  const deadline = Date.now() + KILL_DEADLINE_MS;
  for (;;) {
    const left = new Map([...known, ...findRunProcesses(executionId, rootPid)].filter(isSame).map((item) => [item.pid, item]));
    if (left.size === 0) return;
    if (Date.now() > deadline) throw new Error(`${left.size} process(es) of execution ${executionId} did not stop`);
    for (const { pid } of left.values()) {
      try {
        process.kill(pid, 'SIGKILL');
      } catch (error) {
        if (error.code !== 'ESRCH') throw error;
      }
    }
    known = [...left.values()];
    await sleep(20);
  }
}
