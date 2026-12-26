// A stand-in for the Claude Code CLI: CI has no subscription. `writeFakeClaude`
// in helpers.js writes a small executable that calls `runFakeClaude` with the
// behaviour a test wants. The messages have the shape recorded from the real
// CLI 2.1.355.
import { spawn } from 'node:child_process';
import { appendFileSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const write = (message) => process.stdout.write(`${typeof message === 'string' ? message : JSON.stringify(message)}\n`);
const forever = () => new Promise(() => setInterval(() => {}, 1000));

export const INIT = {
  type: 'system', subtype: 'init', tools: ['Edit', 'Glob', 'Grep', 'Read', 'Write'], mcp_servers: [],
  model: 'claude-fake', permissionMode: 'acceptEdits', apiKeySource: 'none',
};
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

function useTool(id, name, input, { isError = false, meta = {} } = {}) {
  write({ type: 'assistant', message: { content: [{ type: 'thinking', thinking: 'SECRET-THOUGHT' }, { type: 'tool_use', id, name, input }] } });
  write({
    type: 'user',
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

const SCENARIOS = {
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
  /** For the E2E journey: what it does depends on the request; "wait" works until it is stopped. */
  journey(options, prompt) {
    if (prompt.includes('E2E: wait')) return SCENARIOS.hang(options);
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
  appendFileSync(options.record, `${JSON.stringify({ args: process.argv.slice(2), env: process.env, cwd: process.cwd(), prompt })}\n`);
  await SCENARIOS[options.scenario](options, prompt);
}
