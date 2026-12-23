// Translates the output of `claude -p --output-format stream-json` into
// DevPilot's own events (contract §7.8). File contents, tool results and
// thinking are read past and never returned.
import path from 'node:path';

import { EXECUTION_LIMITS, projectRelativePathSchema } from '@devpilot/contracts';

import { ExecutionFailure } from '../execution/failure.js';
import { storableText } from '../system/text.js';

import { AGENT_TOOLS, PERMISSION_MODE } from './claude-arguments.js';

const TOOLS = Object.freeze({ Read: 'read', Grep: 'search', Glob: 'search', Edit: 'edit', Write: 'write' });
const SIGN_IN_ERRORS = new Set(['authentication_failed', 'oauth_org_not_allowed']);

const isObject = (value) => typeof value === 'object' && value !== null && !Array.isArray(value);
const objects = (value) => (Array.isArray(value) ? value.filter(isObject) : []);

/**
 * Why the first message does not allow the run to go on, or null. It must be
 * `system:init` with exactly the tools we asked for: this also catches a CLI
 * update that changes the meaning of a flag.
 */
export function checkFirstMessage(message) {
  if (!isObject(message) || message.type !== 'system' || message.subtype !== 'init') {
    return new ExecutionFailure('agent_failed', 'Claude Code started with unexpected output, so the run was stopped.');
  }
  if (message.apiKeySource !== 'none') {
    return new ExecutionFailure('vendor_key_in_use', 'Claude Code would use an API key, so the run was stopped.');
  }
  const { tools, mcp_servers: servers, permissionMode } = message;
  const sameTools = Array.isArray(tools) && tools.length === AGENT_TOOLS.length && AGENT_TOOLS.every((tool) => tools.includes(tool));
  if (!sameTools || !Array.isArray(servers) || servers.length > 0 || permissionMode !== PERMISSION_MODE) {
    return new ExecutionFailure('agent_failed', 'Claude Code offered other tools than allowed, so the run was stopped.');
  }
  return null;
}

/** The path relative to the project folder, or null for none, the folder itself, or one outside it. */
function projectPath(folder, value) {
  if (typeof value !== 'string' || value === '') return null;
  const relative = path.relative(folder, path.resolve(folder, value));
  const result = projectRelativePathSchema.safeParse(relative);
  return result.success && storableText(relative, relative.length) === relative ? relative : null;
}

/** Follows one run. `folder` is the real path of the project folder. */
export function createEventTranslator(folder) {
  const calls = new Map();
  const denied = new Set();
  let lastText = null;
  let lastError = null;
  let rateLimit = null;
  let result = null;

  function onAssistant(message) {
    // An error of the API arrives as a message of the agent; it is not one.
    lastError = typeof message.error === 'string' ? message.error : null;
    if (lastError) return [];
    const events = [];
    for (const block of objects(message.message?.content)) {
      if (block.type === 'text' && typeof block.text === 'string' && block.text.trim() !== '') {
        lastText = block.text;
        events.push({ type: 'message', payload: { text: storableText(block.text, EXECUTION_LIMITS.EVENT_TEXT_MAX) } });
      } else if (block.type === 'tool_use') {
        const input = isObject(block.input) ? block.input : {};
        calls.set(block.id, {
          tool: Object.hasOwn(TOOLS, block.name) ? TOOLS[block.name] : 'other',
          path: projectPath(folder, input.file_path ?? input.path),
        });
      }
    }
    return events;
  }

  function onUser(message) {
    for (const meta of objects(message.tool_result_meta)) {
      if (meta.refused_by !== undefined || meta.permission_decision?.decision === 'reject') denied.add(meta.id);
    }
    return objects(message.message?.content).flatMap((block) => {
      const call = block.type === 'tool_result' ? calls.get(block.tool_use_id) : undefined;
      if (!call) return [];
      calls.delete(block.tool_use_id);
      return denied.has(block.tool_use_id)
        ? [{ type: 'action_denied', payload: call }]
        : [{ type: 'tool_used', payload: { ...call, succeeded: block.is_error !== true } }];
    });
  }

  function resetTime() {
    const time = new Date(Number(rateLimit?.resetsAt) * 1000);
    return rateLimit?.status === 'rejected' && !Number.isNaN(time.getTime()) ? time : null;
  }

  return {
    /** @returns {{ type: string, payload: object }[]} the events of one message, in order. */
    translate(message) {
      if (!isObject(message)) return [];
      if (message.type === 'assistant') return onAssistant(message);
      if (message.type === 'user') return onUser(message);
      if (message.type === 'result') result = message;
      if (message.type === 'rate_limit_event' && isObject(message.rate_limit_info)) rateLimit = message.rate_limit_info;
      if (message.type === 'system' && message.subtype === 'permission_denied') denied.add(message.tool_use_id);
      return [];
    },

    /** The agent's last message, or null. */
    lastMessage() {
      const text = this.succeeded() && typeof result.result === 'string' && result.result !== '' ? result.result : lastText;
      return text === null ? null : storableText(text, EXECUTION_LIMITS.RESULT_MAX);
    },

    /** Neither `subtype` nor the exit code is enough (docs/research/claude-code-cli-probe.md). */
    succeeded: () =>
      result !== null && result.subtype === 'success' && result.is_error === false && result.terminal_reason === 'completed',

    /** Whether the CLI reported an outcome at all. */
    hasResult: () => result !== null,

    failure() {
      if (result === null) return new ExecutionFailure('agent_failed', 'Claude Code ended without a result.');
      if (SIGN_IN_ERRORS.has(lastError)) {
        return new ExecutionFailure('not_signed_in', 'Claude Code could not sign in. Run `claude auth login`.');
      }
      if (lastError === 'rate_limit' || rateLimit?.status === 'rejected') {
        return new ExecutionFailure('plan_limit_reached', 'The limit of the Claude plan was reached.', { retryAt: resetTime() });
      }
      const reason = /^[a-z_]{1,40}$/.test(result.terminal_reason) ? ` (${result.terminal_reason})` : '';
      return new ExecutionFailure('agent_failed', `Claude Code ended with an error${reason}.`);
    },
  };
}
