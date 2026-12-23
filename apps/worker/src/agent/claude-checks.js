// Checks before a run: the CLI and its sign-in.
import { ExecutionFailure } from '../execution/failure.js';
import { runCommand } from '../system/run-command.js';

import { MIN_CLAUDE_VERSION } from './claude-arguments.js';

const TIMEOUT_MS = 30_000;

/** `[2, 1, 355]` from `2.1.355 (Claude Code)`, or null. */
function parseVersion(text) {
  const match = /^(\d+)\.(\d+)\.(\d+)/.exec(text.trim());
  return match && match.slice(1).map(Number);
}

export function isSupportedVersion(text) {
  const version = parseVersion(text);
  if (!version) return false;
  const oldest = parseVersion(MIN_CLAUDE_VERSION);
  const difference = version.map((part, index) => part - oldest[index]).find((part) => part !== 0) ?? 0;
  return difference >= 0;
}

/**
 * Throws an `ExecutionFailure` unless the CLI is new enough and signed in with
 * a subscription. Runs outside the project folder, so nothing in it is loaded.
 * `claude auth status` prints account details: only the fields read here leave
 * this function, and only as a yes or no.
 */
export async function checkClaude(command, { env, signal }) {
  const run = async (args) => {
    try {
      return await runCommand(command, args, { cwd: '/', env, signal, timeoutMs: TIMEOUT_MS });
    } catch (error) {
      if (signal?.aborted) throw error;
      throw new ExecutionFailure('cli_unavailable', 'Claude Code could not be started. Check that it is installed.');
    }
  };

  const version = await run(['--version']);
  if (version.code !== 0 || !isSupportedVersion(version.stdout.toString())) {
    throw new ExecutionFailure('cli_unavailable', `Claude Code ${MIN_CLAUDE_VERSION} or newer is required.`);
  }

  let status;
  try {
    status = JSON.parse((await run(['auth', 'status'])).stdout.toString());
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
    throw new ExecutionFailure('cli_unavailable', 'Claude Code did not report whether it is signed in.');
  }
  if (status?.loggedIn !== true) {
    throw new ExecutionFailure('not_signed_in', 'Claude Code is not signed in. Run `claude auth login`.');
  }
  if (status.authMethod !== 'claude.ai' || status.apiProvider !== 'firstParty') {
    throw new ExecutionFailure('vendor_key_in_use', 'Claude Code is not signed in with a Claude subscription.');
  }
}
