// A stand-in for the Claude Code CLI: CI has no subscription. `writeFakeClaude`
// in helpers.js writes a small executable that calls `runFakeClaude` with the
// behaviour a test wants. The messages have the shape recorded from the real
// CLI 2.1.355.
import { spawn } from 'node:child_process';
import { appendFileSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const write = (message) => process.stdout.write(`${typeof message === 'string' ? message : JSON.stringify(message)}\n`);
const forever = () => new Promise(() => setInterval(() => {}, 1000));

export const INIT = {
  type: 'system', subtype: 'init', tools: ['Edit', 'Glob', 'Grep', 'Read', 'Write'], mcp_servers: [],
  model: 'claude-fake', permissionMode: 'acceptEdits', apiKeySource: 'none',
};
/** The first message of a run with added agents: the tools of the main agent only. */
export const ORCHESTRATOR_INIT = { ...INIT, tools: ['Task', 'Read', 'Grep', 'Glob'] };
export const RESULT = { type: 'result', subtype: 'success', is_error: false, terminal_reason: 'completed', result: 'All done.' };
/** The answer of the E2E journey: Markdown, with what must not be loaded, opened or run. */
const ANSWER = [
  '## What I did',
  'I changed **three files**, see `a.txt`.\nAll done.',
  '- first\n- second',
  '![pixel](https://image.example/?q=secret)',
  '<img src="https://html.example/x" onerror="document.title=1">',
  'Read [the docs](https://docs.example/a?b=c) or [this](javascript:document.title=1).',
  `\`\`\`\n${'a long line of code '.repeat(20)}\n\`\`\``,
].join('\n\n');
const say = (text) => ({ type: 'assistant', message: { content: [{ type: 'text', text }] } });
const failWith = (error) => ({ type: 'assistant', error, message: { model: '<synthetic>', content: [{ type: 'text', text: 'private@example.com' }] } });

function useTool(id, name, input, { isError = false, meta = {}, parent = null } = {}) {
  write({ type: 'assistant', parent_tool_use_id: parent, message: { content: [{ type: 'thinking', thinking: 'SECRET-THOUGHT' }, { type: 'tool_use', id, name, input }] } });
  write({
    type: 'user',
    parent_tool_use_id: parent,
    message: { content: [{ type: 'tool_result', tool_use_id: id, is_error: isError, content: 'SECRET-CONTENT' }] },
    tool_result_meta: [{ id, ...meta }],
  });
}

/** Changes files as the agent would, and reports it. */
function edit() {
  const file = path.join(process.cwd(), 'a.txt');
  writeFileSync(file, 'changed\n');
  writeFileSync(path.join(process.cwd(), 'new.txt'), 'new\n');
  useTool('t1', 'Edit', { file_path: file });
  useTool('t2', 'Write', { file_path: path.join(process.cwd(), 'new.txt') });
}

/** The steps of `orchestrate`; `call` is the start of the agent that acts, or null for the main agent. */
const STEPS = {
  start(call, name, prompt, extra = {}) {
    const input = { description: 'Work', subagent_type: name, prompt, ...extra };
    write({ type: 'assistant', parent_tool_use_id: null, message: { content: [{ type: 'tool_use', id: call, name: 'Agent', input }] } });
    write({ type: 'system', subtype: 'task_started', tool_use_id: call, subagent_type: name, is_backgrounded: false, task_type: 'local_agent', prompt });
    write({ type: 'user', parent_tool_use_id: call, message: { content: [{ type: 'text', text: prompt }] } });
  },
  /** The CLI does not mark this refusal as one. */
  refusedStart: (name) => useTool(`refused-${name}`, 'Agent', { subagent_type: name, prompt: 'hi' }, { isError: true, meta: { permission_decision: { decision: 'accept' } } }),
  tool(call, name, file, options = {}) {
    const target = path.join(process.cwd(), file);
    if (['Edit', 'Write'].includes(name) && !options.isError) writeFileSync(target, 'changed\n');
    useTool(`${call}-${name}-${file}`, name, { file_path: target }, { ...options, parent: call });
  },
  say: (call, text) => write({ ...say(text), parent_tool_use_id: call }),
  error: (call, error) => write({ ...failWith(error), parent_tool_use_id: call }),
  end(call, report, isError = false) {
    write({
      type: 'user',
      parent_tool_use_id: null,
      message: { content: [{ type: 'tool_result', tool_use_id: call, is_error: isError, content: [{ type: 'text', text: `[FRAME] ${report}` }] }] },
      tool_use_result: { status: 'completed', content: [{ type: 'text', text: report }] },
    });
  },
  raw: (message) => write(message),
  crash: () => process.kill(process.pid, 'SIGKILL'),
  wait: () => new Promise((resolve) => setTimeout(resolve, 5000)),
};

const SCENARIOS = {
  /** `options.steps`, each one a name of `STEPS` and its arguments. */
  async orchestrate(options) {
    write(ORCHESTRATOR_INIT);
    for (const [name, ...values] of options.steps) await STEPS[name](...values);
    write(RESULT);
  },
  /** An added agent works until it is stopped, with a child as in `hang`. */
  orchestrateHang(options) {
    const child = spawn('sleep', ['300'], { detached: true, stdio: 'inherit' });
    appendFileSync(options.record, `${JSON.stringify({ pid: process.pid, childPid: child.pid })}\n`);
    write(ORCHESTRATOR_INIT);
    STEPS.start('c1', 'agent_1', 'Work.');
    STEPS.tool('c1', 'Edit', 'a.txt');
    return forever();
  },
  success() {
    write(INIT);
    write(say('Working on it.'));
    edit();
    useTool('t3', 'Read', { file_path: '/etc/passwd' }, { isError: true, meta: { refused_by: 'rule' } });
    write(RESULT);
  },
  /** Writes a file that Git ignores, and hides a new one by editing `.gitignore`. */
  ignoredFiles() {
    write(INIT);
    const files = { 'ignored.txt': 'IGNORED\n', '.gitignore': 'ignored.txt\nhidden.js\n', 'hidden.js': 'HIDDEN\n' };
    for (const [name, text] of Object.entries(files)) {
      const file = path.join(process.cwd(), name);
      writeFileSync(file, text);
      useTool(name, 'Write', { file_path: file });
    }
    write(RESULT);
  },
  /** Beside the agent, somebody makes files that are closed to it. */
  closedFiles() {
    write(INIT);
    edit();
    mkdirSync('sub/secrets', { recursive: true });
    for (const name of ['.ENV.local', 'server.pem', 'sub/secrets/key.txt']) writeFileSync(name, 'TOKEN\n');
    write(RESULT);
  },
  agentError() {
    write(INIT);
    edit();
    write({ ...RESULT, is_error: true, terminal_reason: 'api_error', result: 'private@example.com' });
  },
  notSignedInDuringRun() {
    write(INIT);
    write(failWith('authentication_failed'));
    write({ ...RESULT, is_error: true, terminal_reason: 'api_error' });
  },
  planLimit(options) {
    write(INIT);
    if (options.change) edit();
    write({ type: 'rate_limit_event', rate_limit_info: { status: 'rejected', resetsAt: 1798059000 } });
    write(failWith('rate_limit'));
    write({ ...RESULT, is_error: true, terminal_reason: 'api_error' });
  },
  crash() {
    write(INIT);
    edit();
    process.kill(process.pid, 'SIGKILL');
    return forever();
  },
  /** Works until it is stopped, with a child in its own process group, as the CLI has. */
  hang(options) {
    const child = spawn('sleep', ['300'], { detached: true, stdio: 'inherit' });
    appendFileSync(options.record, `${JSON.stringify({ pid: process.pid, childPid: child.pid })}\n`);
    if (options.ignoreSigterm) process.on('SIGTERM', () => {});
    write(INIT);
    edit();
    return forever();
  },
  /** Ends well, but leaves a process that holds its output open. */
  leftover(options) {
    const child = spawn('sleep', ['300'], { detached: true, stdio: 'inherit' });
    child.unref();
    appendFileSync(options.record, `${JSON.stringify({ pid: process.pid, childPid: child.pid })}\n`);
    write(INIT);
    write(RESULT);
  },
  /** `options.first` in place of the expected first message; the agent would act 5 s later, enough for a busy computer to stop it. */
  async wrongFirst(options) {
    write(options.first);
    await new Promise((resolve) => setTimeout(resolve, 5000));
    edit();
    write(RESULT);
  },
  unreadable() {
    write(INIT);
    write('{"type":"assistant","mess');
    write('not json at all');
    write([1, 2]);
  },
  /** Succeeds, but the repository cannot be read afterwards. */
  breakGit() {
    write(INIT);
    edit();
    renameSync(path.join(process.cwd(), '.git'), path.join(process.cwd(), 'moved'));
    write(RESULT);
  },
  silent() {},
  /** Two agents that work at the same time: `agent_1` writes a file, `agent_2` tries a closed one. */
  orchestratedJourney() {
    write(ORCHESTRATOR_INIT);
    write(say('Two agents can do this.'));
    STEPS.start('c1', 'agent_1', 'Write team.txt.');
    STEPS.start('c2', 'agent_2', 'Look at <b>a.txt</b>.');
    STEPS.tool('c2', 'Read', 'a.txt');
    STEPS.tool('c1', 'Write', 'team.txt');
    STEPS.tool('c2', 'Read', '.env', { isError: true, meta: { refused_by: 'rule' } });
    STEPS.end('c1', 'I wrote team.txt.');
    STEPS.end('c2', 'It looks right.');
    write({ ...RESULT, result: 'Both agents are done.' });
  },
  /** For the E2E journey: what it does depends on the request and the agents; "wait" works until it is stopped. */
  journey(options, prompt) {
    if (prompt.includes('E2E: wait')) return SCENARIOS.hang(options);
    if (process.argv.includes('--agents')) return SCENARIOS.orchestratedJourney();
    write(INIT);
    write(say('Working on <b>it</b>. <img src=x onerror="document.title=1">'));
    edit();
    const manifest = path.join(process.cwd(), 'package.json');
    writeFileSync(manifest, '{ "scripts": { "test": "echo <img src=x>" } }\n');
    useTool('t3', 'Write', { file_path: manifest });
    useTool('t4', 'Read', { file_path: path.join(process.cwd(), '.env') }, { isError: true, meta: { refused_by: 'rule' } });
    write({ ...RESULT, result: ANSWER });
  },
};

/** How the second call, for a commit message, goes: `options.suggestion`. */
const SUGGESTIONS = {
  ok: (options) => write({ ...RESULT, result: options.message ?? 'Change two files\n\nThe texts are new.' }),
  empty: () => write({ ...RESULT, result: '' }),
  error: () => write({ ...RESULT, is_error: true, terminal_reason: 'api_error', result: 'private@example.com' }),
  planLimit() {
    write(failWith('rate_limit'));
    write({ ...RESULT, is_error: true, terminal_reason: 'api_error' });
  },
  hang: forever,
};

async function suggest(options, prompt) {
  const call = { args: process.argv.slice(2), env: process.env, cwd: process.cwd(), files: readdirSync('.'), pid: process.pid, prompt };
  appendFileSync(options.suggestionRecord, `${JSON.stringify(call)}\n`);
  write({ ...INIT, tools: options.suggestionTools ?? [], permissionMode: 'default' });
  await SUGGESTIONS[options.suggestion ?? 'ok'](options);
}

/** The file of `--agents`, when there is one: where it is, who can open it and what it says. */
function readAgents() {
  const index = process.argv.indexOf('--agents');
  if (index === -1) return {};
  const file = process.argv[index + 1];
  const modes = [path.dirname(file), file].map((name) => (statSync(name).mode & 0o777).toString(8));
  return { agentsFile: file, agentsModes: modes, agents: JSON.parse(readFileSync(file, 'utf8')) };
}

export async function runFakeClaude(options) {
  const [command] = process.argv.slice(2);
  if (command === '--version') return void write(options.version ?? '2.1.355 (Claude Code)');
  if (command === 'auth') {
    write(options.auth ?? { loggedIn: true, authMethod: 'claude.ai', apiProvider: 'firstParty', email: 'private@example.com' });
    if (options.auth?.loggedIn === false) process.exitCode = 1;
    return;
  }
  const prompt = readFileSync(0, 'utf8');
  if (process.argv[process.argv.indexOf('--tools') + 1] === '') return suggest(options, prompt);
  appendFileSync(options.record, `${JSON.stringify({ args: process.argv.slice(2), env: process.env, cwd: process.cwd(), prompt, ...readAgents() })}\n`);
  await SCENARIOS[options.scenario](options, prompt);
}
