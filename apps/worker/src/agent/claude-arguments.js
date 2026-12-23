// How Claude Code is started. Tested against the real CLI in
// docs/research/claude-code-file-rules.md: change nothing here without
// repeating that probe.

/** The oldest version the file rules were tested with. */
export const MIN_CLAUDE_VERSION = '2.1.355';

export const AGENT_TOOLS = Object.freeze(['Read', 'Grep', 'Glob', 'Edit', 'Write']);
export const PERMISSION_MODE = 'acceptEdits';

/** Closed for reading and writing. A pattern without a slash matches at any depth. */
const CLOSED = [
  '.env*', '.git', '.git/**',
  // Keys and passwords (ADR-005, addition)
  '*.pem', '*.key', '*.p12', '*.pfx', '.npmrc', '.netrc', '.pypirc',
  'id_rsa*', 'id_dsa*', 'id_ecdsa*', 'id_ed25519*', 'credentials*.json', 'secrets/**',
];
/** The agent's own settings: closed for writing. */
const READ_ONLY = ['.claude/**', 'CLAUDE.md', 'CLAUDE.local.md', '.mcp.json'];

export const DENY_RULES = Object.freeze([
  ...CLOSED.flatMap((pattern) => [`Read(${pattern})`, `Edit(${pattern})`]),
  ...READ_ONLY.map((pattern) => `Edit(${pattern})`),
]);

export const CLAUDE_ARGUMENTS = Object.freeze([
  '-p',
  '--output-format', 'stream-json', '--verbose',
  '--restricted',
  '--tools', AGENT_TOOLS.join(','),
  '--permission-mode', PERMISSION_MODE,
  '--permission-prompts', 'none',
  '--strict-mcp-config',
  '--disable-slash-commands',
  // Otherwise the CLI keeps a copy of everything the agent read, outside DevPilot.
  '--no-session-persistence',
  '--settings', JSON.stringify({ permissions: { deny: DENY_RULES } }),
]);
