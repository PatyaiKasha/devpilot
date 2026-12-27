// Translates the output of `claude -p --output-format stream-json` into
// DevPilot's own events (contract §7.8). File contents, tool results and
// thinking are read past and never returned.
import path from 'node:path';

import { EXECUTION_LIMITS, projectRelativePathSchema } from '@devpilot/contracts';

import { ExecutionFailure } from '../execution/failure.js';
import { storableText } from '../system/text.js';

import { START_TOOLS } from './claude-arguments.js';

const TOOLS = Object.freeze({ Read: 'read', Grep: 'search', Glob: 'search', Edit: 'edit', Write: 'write' });
const SIGN_IN_ERRORS = new Set(['authentication_failed', 'oauth_org_not_allowed']);

const isObject = (value) => typeof value === 'object' && value !== null && !Array.isArray(value);
const objects = (value) => (Array.isArray(value) ? value.filter(isObject) : []);

/**
 * Why the first message does not allow the run to go on, or null. It must be
 * `system:init` with exactly the tools of `mode` (claude-arguments.js): this
 * also catches a CLI update that changes the meaning of a flag.
 */
export function checkFirstMessage(message, mode) {
  if (!isObject(message) || message.type !== 'system' || message.subtype !== 'init') {
    return new ExecutionFailure('agent_failed', 'Claude Code started with unexpected output, so the run was stopped.');
  }
  if (message.apiKeySource !== 'none') {
    return new ExecutionFailure('vendor_key_in_use', 'Claude Code would use an API key, so the run was stopped.');
  }
  const { tools, mcp_servers: servers, permissionMode } = message;
  const sameTools = Array.isArray(tools) && tools.length === mode.tools.length && mode.tools.every((tool) => tools.includes(tool));
  if (!sameTools || !Array.isArray(servers) || servers.length > 0 || permissionMode !== mode.permissionMode) {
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

const eventText = (text) => storableText(text, EXECUTION_LIMITS.EVENT_TEXT_MAX);
const hasText = (value) => typeof value === 'string' && value.trim() !== '';

/**
 * Follows one run. `folder` is the real path of the project folder. With
 * `agents` and `mainTools` (`orchestratorMode` in claude-arguments.js), the
 * main agent can start others: then every step names the call it belongs to,
 * and `violation` watches what the first message does not show (ADR-008).
 */
export function createEventTranslator(folder, { agents, mainTools } = {}) {
  const calls = new Map();
  /** The starts of added agents by the ID of the tool call; steps of an agent name it as their parent. */
  const agentCalls = new Map();
  let violation = null;
  const denied = new Set();
  let lastText = null;
  let lastError = null;
  let rateLimit = null;
  let result = null;

  const stopRun = (code, text) => {
    violation ??= new ExecutionFailure(code, text);
  };
  function stopForUnknownAgent() {
    stopRun('agent_failed', 'Claude Code started an agent that was not added, so the run was stopped.');
    return [];
  }

  /** The call that `message` is a step of; null for the main agent, undefined for an agent that must not run. */
  function callerOf(message) {
    const parent = agents ? (message.parent_tool_use_id ?? null) : null;
    return parent === null ? null : agentCalls.get(parent);
  }

  /** What every event of a step holds. Runs without added agents have no calls. */
  const callOf = (caller) => (agents ? { agentCall: caller?.number ?? null } : {});

  function onStart(id, name, input) {
    if (agentCalls.size === EXECUTION_LIMITS.AGENT_CALLS_MAX) {
      const limit = EXECUTION_LIMITS.AGENT_CALLS_MAX;
      stopRun('agent_limit_reached', `The main agent tried to start agents more than ${limit} times, so the run was stopped.`);
      return [];
    }
    const { agentProfileId, tools } = agents.get(name);
    const call = { number: agentCalls.size + 1, name, tools, isIsolated: input.isolation !== undefined, hasFailed: false };
    agentCalls.set(id, call);
    const text = hasText(input.prompt) ? eventText(input.prompt) : 'No request.';
    return [{ type: 'agent_started', payload: { agentCall: call.number, agentProfileId, text } }];
  }

  /**
   * The end of a call. The last message of an agent comes only here, in the
   * data for programs; the text for the main agent is framed by the CLI.
   */
  function onAgentEnd({ number, hasFailed }, block, message) {
    const succeeded = block.is_error !== true && !hasFailed;
    // The text of an error is the CLI's, and can hold account details.
    const texts = succeeded ? objects(message.tool_use_result?.content).map(({ text }) => text) : [];
    const report = texts.filter(hasText).join('\n\n');
    return [
      ...(report ? [{ type: 'message', payload: { agentCall: number, text: eventText(report) } }] : []),
      { type: 'agent_finished', payload: { agentCall: number, succeeded } },
    ];
  }

  function onAssistant(message) {
    const caller = callerOf(message);
    if (caller === undefined) return stopForUnknownAgent();
    // An error of the API arrives as a message of the agent; it is not one.
    const error = typeof message.error === 'string' ? message.error : null;
    if (caller === null) lastError = error;
    else caller.hasFailed = error !== null;
    if (error) return [];
    const events = [];
    for (const block of objects(message.message?.content)) {
      if (block.type === 'text' && hasText(block.text)) {
        // The result of the run is a text of the main agent.
        if (caller === null) lastText = block.text;
        events.push({ type: 'message', payload: { ...callOf(caller), text: eventText(block.text) } });
      } else if (block.type === 'tool_use') {
        const input = isObject(block.input) ? block.input : {};
        if (caller === null && START_TOOLS.includes(block.name) && agents?.has(input.subagent_type)) {
          events.push(...onStart(block.id, input.subagent_type, input));
          continue;
        }
        calls.set(block.id, {
          isAllowed: !agents || (caller?.tools ?? mainTools).includes(block.name),
          step: {
            ...callOf(caller),
            tool: Object.hasOwn(TOOLS, block.name) ? TOOLS[block.name] : 'other',
            path: projectPath(folder, input.file_path ?? input.path),
          },
        });
      }
    }
    return events;
  }

  function onUser(message) {
    if (callerOf(message) === undefined) return stopForUnknownAgent();
    for (const meta of objects(message.tool_result_meta)) {
      if (meta.refused_by !== undefined || meta.permission_decision?.decision === 'reject') denied.add(meta.id);
    }
    return objects(message.message?.content).flatMap((block) => {
      if (block.type !== 'tool_result') return [];
      const agentCall = agentCalls.get(block.tool_use_id);
      if (agentCall) return onAgentEnd(agentCall, block, message);
      const call = calls.get(block.tool_use_id);
      if (!call) return [];
      calls.delete(block.tool_use_id);
      const { step, isAllowed } = call;
      const succeeded = block.is_error !== true;
      // The CLI does not mark the refusal of a tool or an agent that does not exist for the caller.
      if (denied.has(block.tool_use_id) || (!isAllowed && !succeeded)) return [{ type: 'action_denied', payload: step }];
      if (!isAllowed) stopRun('agent_failed', 'An agent used a tool that it must not have, so the run was stopped.');
      return [{ type: 'tool_used', payload: { ...step, succeeded } }];
    });
  }

  /** The CLI announces the start of an agent before its first step. */
  function onTaskStarted(message) {
    const call = agentCalls.get(message.tool_use_id);
    if (!call || message.subagent_type !== call.name) stopForUnknownAgent();
    else if (call.isIsolated || message.is_backgrounded === true) {
      stopRun('agent_failed', 'Claude Code started an agent in the background or in another folder, so the run was stopped.');
    }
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
      if (agents && message.type === 'system' && message.subtype === 'task_started') onTaskStarted(message);
      return [];
    },

    /** Why the run must be stopped at once, or null. The events of the same message are valid. */
    violation: () => violation,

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
