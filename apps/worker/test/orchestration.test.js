// Runs whose main agent starts others (ADR-008), with a fake CLI. What the
// real one does is in docs/research/claude-code-orchestrator.md.
import { existsSync } from 'node:fs';
import path from 'node:path';

import { EXECUTION_LIMITS } from '@devpilot/contracts';
import { createDbClient } from '@devpilot/database';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { DENY_RULES, START_DENY_RULES } from '../src/agent/claude-arguments.js';
import { createProcessor } from '../src/execution/processor.js';
import { createExecutionQueue } from '../src/execution/queue.js';

import { INIT, ORCHESTRATOR_INIT } from './fake-claude.js';
import { agentsFilesOf, createFixtures, createWorkspace, isAlive, silentLogger, TEST_DATABASE_URL, waitFor } from './helpers.js';

// Its own owner: test files run in parallel and delete the records of theirs.
const OWNER = '30bce500-0000-4000-8000-000000000004';

/** Steps of the fake CLI: `agent_1` of `withAgents` can edit, `agent_2` is read only. */
const EDITOR = ['start', 'c1', 'agent_1', 'Fix a.txt.'];
const READER = ['start', 'c2', 'agent_2', 'Check a.txt.'];

describe.skipIf(!TEST_DATABASE_URL)('orchestrated runs', () => {
  const db = TEST_DATABASE_URL ? createDbClient({ connectionString: TEST_DATABASE_URL }) : undefined;
  let workspace;
  let fixtures;

  beforeEach(async () => {
    workspace = createWorkspace();
    fixtures = createFixtures(db, OWNER, workspace);
    await fixtures.cleanUp();
  });
  afterEach(() => workspace.remove());
  afterAll(async () => {
    await fixtures?.cleanUp();
    await db?.$disconnect();
  });

  /** Runs the fake CLI and checks what holds for every outcome: no file of the worker is left. */
  async function run(fake, { during, signal = new AbortController().signal, now } = {}) {
    const { id } = await fixtures.createExecution({ isOrchestrated: true });
    const queue = createExecutionQueue(db, { ownerId: OWNER, now });
    const config = { projectRoots: [workspace.root], claudeCommand: workspace.fakeClaude(fake) };
    const processor = createProcessor({ queue, config, logger: silentLogger, watchMs: 20, graceMs: 300 });
    const running = processor.run(await queue.takeNext(), signal);
    await during?.(id);
    await running;
    expect(agentsFilesOf(id)).toEqual([]);
    return fixtures.read(id);
  }
  const runSteps = (steps) => run({ scenario: 'orchestrate', steps });

  /** Events as `[agentCall, type, the rest]`, without the changes of the status. */
  const steps = (record) =>
    record.events
      .filter(({ eventType }) => eventType !== 'status_changed')
      .map(({ eventType, payload: { agentCall, ...rest } }) => [agentCall, eventType, rest]);

  it('stores the result, the changes and which agent did what', async () => {
    const record = await runSteps([
      ['say', null, 'I ask the developer.'],
      EDITOR,
      ['say', 'c1', 'On it.'],
      ['tool', 'c1', 'Edit', 'a.txt'],
      ['end', 'c1', 'Fixed.'],
      READER,
      ['tool', 'c2', 'Read', 'a.txt'],
      ['end', 'c2', 'Looks good.'],
    ]);
    expect(record).toMatchObject({ status: 'completed', result: 'All done.', changedFiles: [{ path: 'a.txt', change: 'modified', ignored: false }] });
    // Neither the request that reaches the agent as a message nor the frame of its report is stored.
    expect(steps(record)).toEqual([
      [null, 'message', { text: 'I ask the developer.' }],
      [1, 'agent_started', { agentProfileId: 'p1', text: 'Fix a.txt.' }],
      [1, 'message', { text: 'On it.' }],
      [1, 'tool_used', { tool: 'edit', path: 'a.txt', succeeded: true }],
      [1, 'message', { text: 'Fixed.' }],
      [1, 'agent_finished', { succeeded: true }],
      [2, 'agent_started', { agentProfileId: 'p2', text: 'Check a.txt.' }],
      [2, 'tool_used', { tool: 'read', path: 'a.txt', succeeded: true }],
      [2, 'message', { text: 'Looks good.' }],
      [2, 'agent_finished', { succeeded: true }],
    ]);
  });

  it('gives the CLI the probed flags, and the agents in a private file outside the project', async () => {
    await runSteps([]);
    const [call] = workspace.records();
    const value = (flag) => call.args[call.args.indexOf(flag) + 1];
    expect(value('--tools')).toBe('Agent,Read,Grep,Glob,Edit,Write');
    expect(value('--agent')).toBe('orchestrator');
    expect(JSON.parse(value('--settings'))).toEqual({ permissions: { deny: [...DENY_RULES, ...START_DENY_RULES] } });
    expect(call.args).toEqual(expect.arrayContaining(['--restricted', '--strict-mcp-config', '--no-session-persistence']));
    expect(call.env.CLAUDE_CODE_DISABLE_BACKGROUND_TASKS).toBe('1');
    expect(call.agentsModes).toEqual(['700', '600']);
    expect(call.agentsFile.startsWith(workspace.root)).toBe(false);
    expect(existsSync(path.dirname(call.agentsFile))).toBe(false);

    // The name of a profile, here one of a built-in agent, is only in the description.
    expect(Object.keys(call.agents)).toEqual(['orchestrator', 'agent_1', 'agent_2']);
    const { orchestrator, agent_1: editor, agent_2: reader } = call.agents;
    expect(orchestrator.tools).toEqual(['Agent(agent_1,agent_2)', 'Read', 'Grep', 'Glob']);
    expect(editor.tools).toEqual(['Read', 'Grep', 'Glob', 'Edit', 'Write']);
    expect(reader.tools).toEqual(['Read', 'Grep', 'Glob']);
    expect(editor.description).toBe('Explore: developer. Can edit files.');
    expect(reader.description).toBe('Critic: reviewer. Read only.');
  });

  it('gives every agent its own instructions and documents, and the main one the request', async () => {
    await runSteps([]);
    const [{ prompt, agents }] = workspace.records();
    for (const text of ['Write well.', 'Use ESM.', 'Short sentences.', 'Task: Typos', 'Fix the typos.']) expect(prompt).toContain(text);
    expect(prompt).not.toMatch(/Build it|Check it|Small steps|edit and create files/);
    for (const text of ['Build it.', 'Use ESM.', 'Small steps.', 'You cannot run commands', 'edit and create files']) expect(agents.agent_1.prompt).toContain(text);
    for (const text of ['Check it.', 'Use ESM.', 'You cannot run commands', 'not change them']) expect(agents.agent_2.prompt).toContain(text);
    expect(agents.agent_2.prompt).not.toMatch(/Small steps|Short sentences|Build it/);
    expect(agents.orchestrator.prompt).toMatch(/one agent at a time[^]*say what is missing/);
    // The owner sees the decisions of the main agent only when it writes them down.
    expect(agents.orchestrator.prompt).toMatch(/Begin that text with a line "Why: "[^]*call an agent by the name in its description/);
    expect(agents.orchestrator.prompt).toMatch(/agents you did not use, with the reason, and every change that no other agent checked/);
    expect(agents.agent_1.prompt).not.toContain('Why: ');
  });

  it('keeps the steps of two agents apart that work at the same time', async () => {
    const record = await runSteps([
      EDITOR,
      ['start', 'c2', 'agent_1', 'Make b.txt.'],
      ['tool', 'c2', 'Write', 'b.txt'],
      ['tool', 'c1', 'Edit', 'a.txt'],
      ['end', 'c2', 'Second.'],
      ['say', 'c1', 'Still here.'],
      ['end', 'c1', 'First.'],
    ]);
    expect(record.status).toBe('completed');
    expect(steps(record).map(([call, type, { path: file, text }]) => [call, type, file ?? text])).toEqual([
      [1, 'agent_started', 'Fix a.txt.'],
      [2, 'agent_started', 'Make b.txt.'],
      [2, 'tool_used', 'b.txt'],
      [1, 'tool_used', 'a.txt'],
      [2, 'message', 'Second.'],
      [2, 'agent_finished', undefined],
      [1, 'message', 'Still here.'],
      [1, 'message', 'First.'],
      [1, 'agent_finished', undefined],
    ]);
  });

  it('goes on after a refused tool and a refused start, which has no number', async () => {
    const record = await runSteps([
      ['refusedStart', 'general-purpose'],
      ['tool', null, 'Write', 'main.txt', { isError: true }],
      READER,
      ['tool', 'c2', 'Bash', 'a.txt', { isError: true }],
      ['tool', 'c2', 'Read', '.env', { isError: true, meta: { refused_by: 'rule' } }],
      ['tool', 'c2', 'Read', 'gone.txt', { isError: true }],
      ['end', 'c2', 'Done.'],
    ]);
    expect(record).toMatchObject({ status: 'completed', changedFiles: [] });
    expect(steps(record).filter(([, type]) => /action|tool|started/.test(type))).toEqual([
      [null, 'action_denied', { tool: 'other', path: null }],
      [null, 'action_denied', { tool: 'write', path: 'main.txt' }],
      [1, 'agent_started', { agentProfileId: 'p2', text: 'Check a.txt.' }],
      [1, 'action_denied', { tool: 'other', path: 'a.txt' }],
      [1, 'action_denied', { tool: 'read', path: '.env' }],
      [1, 'tool_used', { tool: 'read', path: 'gone.txt', succeeded: false }],
    ]);
  });

  /** After the forbidden step the fake waits 5 s, so a run that is not stopped would change `late.txt`. */
  const LATE = [['wait'], ['start', 'late', 'agent_1', 'More.'], ['tool', 'late', 'Write', 'late.txt']];

  it.each([
    ['a read-only agent changed a file', [READER, ['tool', 'c2', 'Edit', 'a.txt']], /must not have/, ['a.txt']],
    ['the main agent changed a file', [['tool', null, 'Write', 'main.txt']], /must not have/, ['main.txt']],
    ['an agent ran a command', [EDITOR, ['tool', 'c1', 'Bash', 'a.txt']], /must not have/, []],
    ['an agent started another one', [EDITOR, ['tool', 'c1', 'Agent', 'a.txt']], /must not have/, []],
    ['a built-in agent started', [['start', 'c1', 'general-purpose', 'Hi.']], /not added/, []],
    ['a step came from an unknown agent', [['say', 'nobody', 'Hi.']], /not added/, []],
    ['a result came from an unknown agent', [['raw', { type: 'user', parent_tool_use_id: 'nobody', message: { content: [] } }]], /not added/, []],
    ['another agent started than the one asked for', [EDITOR, ['raw', { type: 'system', subtype: 'task_started', tool_use_id: 'c1', subagent_type: 'agent_2' }]], /not added/, []],
    ['an agent went to the background', [EDITOR, ['raw', { type: 'system', subtype: 'task_started', tool_use_id: 'c1', subagent_type: 'agent_1', is_backgrounded: true }]], /background/, []],
    ['an agent worked in another folder', [['start', 'c1', 'agent_1', 'Hi.', { isolation: 'worktree' }]], /another folder/, []],
  ])('stops the run when %s', async (_name, forbidden, message, changed) => {
    const record = await runSteps([...forbidden, ...LATE]);
    expect(record).toMatchObject({ status: 'failed', failureCode: 'agent_failed', failureMessage: expect.stringMatching(message) });
    expect(record.changedFiles.map((file) => file.path)).toEqual(changed);
    // What happened is not hidden.
    if (changed.length > 0) expect(steps(record).at(-1).slice(1)).toMatchObject(['tool_used', { succeeded: true, path: changed[0] }]);
  });

  it('allows 10 starts, and stops at the next one with the changes until then', async () => {
    const max = EXECUTION_LIMITS.AGENT_CALLS_MAX;
    const starts = (count) => Array.from({ length: count }, (_, index) => [
      ['start', `s${index}`, 'agent_1', `Part ${index}.`],
      ['tool', `s${index}`, 'Write', `part-${index}.txt`],
      ['end', `s${index}`, 'Done.'],
    ]).flat();
    const refused = [['refusedStart', 'Plan']];
    expect(await runSteps([...refused, ...starts(max)])).toMatchObject({ status: 'completed' });
    workspace.remove();
    workspace = createWorkspace();
    await fixtures.cleanUp();
    fixtures = createFixtures(db, OWNER, workspace);

    const record = await runSteps([...refused, ...starts(max), ['start', 'over', 'agent_1', 'One more.'], ...LATE]);
    expect(record).toMatchObject({ status: 'failed', failureCode: 'agent_limit_reached' });
    expect(record.changedFiles).toHaveLength(max);
    expect(record.changesTree).not.toBeNull();
    expect(steps(record).filter(([, type]) => type === 'agent_started').map(([call]) => call)).toEqual(Array.from({ length: max }, (_, index) => index + 1));
  });

  const PLAN_LIMIT = ['raw', { type: 'rate_limit_event', rate_limit_info: { status: 'rejected', resetsAt: 1798059000 } }];
  const API_ERROR = ['raw', { type: 'result', subtype: 'success', is_error: true, terminal_reason: 'api_error', result: 'private@example.com' }];

  it('says so when the plan limit is reached inside an agent, without the text of the CLI', async () => {
    const record = await run({
      scenario: 'orchestrate',
      steps: [
        ['say', null, 'I ask the developer.'], EDITOR, ['tool', 'c1', 'Edit', 'a.txt'], PLAN_LIMIT, ['error', 'c1', 'rate_limit'],
        ['end', 'c1', 'private@example.com'], ['error', null, 'rate_limit'], API_ERROR, ['crash'],
      ],
    });
    expect(record).toMatchObject({ status: 'failed', failureCode: 'plan_limit_reached', retryAt: new Date(1798059000_000), result: 'I ask the developer.' });
    expect(record.changedFiles).toHaveLength(1);
    expect(steps(record).at(-1)).toEqual([1, 'agent_finished', { succeeded: false }]);
    expect(JSON.stringify(record)).not.toContain('private@example');
  });

  it('takes the result and the error of the run from the main agent only', async () => {
    const own = [['say', null, 'Mine.'], EDITOR, ['say', 'c1', 'Theirs.']];
    expect(await runSteps([...own, ['crash']])).toMatchObject({ status: 'failed', failureCode: 'agent_failed', result: 'Mine.' });
    // An agent that could not sign in does not make it the error of the run.
    const record = await runSteps([...own, ['error', 'c1', 'authentication_failed'], ['end', 'c1', 'x', true], API_ERROR, ['crash']]);
    expect(record).toMatchObject({ status: 'failed', failureCode: 'agent_failed' });
  });

  it.each([
    ['the tools of a run without added agents', INIT],
    ['an MCP server', { ...ORCHESTRATOR_INIT, mcp_servers: [{ name: 'x', status: 'connected' }] }],
  ])('stops before the agent acts when the first message shows %s', async (_name, first) => {
    const record = await run({ scenario: 'wrongFirst', first });
    expect(record).toMatchObject({ status: 'failed', failureCode: 'agent_failed', changedFiles: [] });
  });

  describe('while an agent works', () => {
    const isRunning = (id) => waitFor(async () => (await fixtures.read(id)).events.some((e) => e.eventType === 'tool_used'));
    const expectStopped = (record, expected) => {
      expect(record).toMatchObject(expected);
      expect(record.changedFiles).toHaveLength(1);
      const { pid, childPid } = workspace.records().find((entry) => entry.childPid);
      expect([pid, childPid].filter(isAlive)).toEqual([]);
    };

    it('a cancel stops everything', async () => {
      const record = await run({ scenario: 'orchestrateHang' }, {
        during: async (id) => { await isRunning(id); await fixtures.requestCancel(id); },
      });
      expectStopped(record, { status: 'cancelled', failureCode: null });
    });

    it('the time limit stops everything', async () => {
      const realNow = Date.now;
      try {
        // As in processor.test.js: 45 of the 60 s have passed, and then the clock jumps.
        const record = await run({ scenario: 'orchestrateHang' }, {
          now: () => new Date(realNow() - 45_000),
          during: async (id) => { await isRunning(id); vi.spyOn(Date, 'now').mockImplementation(() => realNow() + 16_000); },
        });
        expectStopped(record, { status: 'failed', failureCode: 'timed_out' });
      } finally {
        vi.restoreAllMocks();
      }
    });
  });
});
