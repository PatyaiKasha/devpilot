// Files that a tool or a person runs, or that decide what is run, after the
// agent is gone (docs/research/worker-security-review.md, "Remaining risks").
// The agent cannot run commands, but it can change these. The list works by
// name, so it cannot be complete: any source file runs once the project does.
// The API does not say which files Git ignores, so usual folders of installed
// and built files stand in for them.
const RULES = [
  {
    reason: 'installed or built code',
    folders: ['node_modules', 'bower_components', 'vendor', '.venv', 'venv', 'site-packages', '.yarn', 'dist', 'build', 'out', 'target', '.next', '__pycache__'],
  },
  {
    reason: 'CI workflow',
    paths: [/^\.github\/(workflows|actions)\//, /^\.(circleci|buildkite|woodpecker|forgejo|gitea)\//],
    names: [/^\.gitlab-ci\.ya?ml$/, /^\.travis\.yml$/, /^jenkinsfile/, /^azure-pipelines.*\.ya?ml$/, /^bitbucket-pipelines\.ya?ml$/, /^action\.ya?ml$/],
  },
  {
    reason: 'hook or editor settings',
    folders: ['.husky', '.githooks', '.vscode', '.idea', '.devcontainer', '.claude', '.cursor'],
    names: [/^\.pre-commit-config\.ya?ml$/, /^\.?lefthook(-local)?\.(ya?ml|toml|json)$/, /^\.envrc$/, /^\.mcp\.json$/, /^\.gitmodules$/, /^\.gitattributes$/, /^\.gitconfig$/, /^\.(bash|zsh)(rc|env)$/, /^\.(bash_)?profile$/],
  },
  {
    reason: 'build or package file',
    names: [
      /^package\.json$/, /^(package-lock|npm-shrinkwrap)\.json$/, /^pnpm-(lock|workspace)\.yaml$/, /^\.pnpmfile\.[cm]?js$/, /^yarn\.lock$/, /^\.yarnrc(\.yml)?$/, /^bun\.lockb?$/, /^bunfig\.toml$/, /^deno\.(jsonc?|lock)$/,
      /^(gnu)?makefile/, /\.mk$/, /^cmakelists\.txt$/, /\.cmake$/, /^meson\.build$/, /^\.?justfile$/, /^taskfile\.ya?ml$/, /^(build|workspace|module)(\.bazel)?$/,
      /^(rake|gem|proc|vagrant|brew|tilt|jake|danger|fast)file(\.lock)?$/, /\.(gemspec|rake)$/,
      /\.gradle(\.kts)?$/, /^gradle(w|-wrapper\.(jar|properties))$/, /^mvnw$/, /^pom\.xml$/, /^build\.(xml|sbt|rs|zig)$/, /\.(cs|fs|vb)proj$/, /^directory\.build\.(props|targets)$/,
      /^cargo\.(toml|lock)$/, /^go\.(mod|sum|work)$/, /^(setup|noxfile|conftest|tasks|fabfile|manage)\.py$/, /^(pyproject|pipfile|pdm|poetry|uv)(\.toml|\.lock)?$/, /^(setup|tox)\.(cfg|ini)$/, /^requirements.*\.txt$/,
      /^composer\.(json|lock)$/, /^mix\.exs$/, /^(docker|container)file/, /\.dockerfile$/, /^(docker-)?compose.*\.ya?ml$/, /^(flake|default|shell)\.nix$/,
    ],
  },
  {
    reason: 'script',
    folders: ['scripts', 'script', 'bin'],
    names: [/\.(sh|bash|zsh|fish|ksh|csh|ps1|psm1|bat|cmd|vbs|applescript|awk)$/],
  },
  {
    reason: 'configuration that is code',
    names: [/\.config\.[cm]?[jt]sx?$/, /^\..+rc\.[cm]?[jt]s$/, /^(gulpfile|gruntfile)(\..+)?\.[cm]?[jt]s$/],
  },
];

/**
 * Why the file at `path` (relative to the project) can run later, as a few
 * words such as "CI workflow", or null when no rule names it. Case does not
 * matter, because it does not on every file system.
 *
 * @param {string} path
 * @returns {string | null}
 */
export function runsLater(path) {
  const normalized = path.toLowerCase();
  const segments = normalized.split('/');
  const name = segments.pop();
  const rule = RULES.find(
    ({ folders = [], paths = [], names = [] }) =>
      segments.some((segment) => folders.includes(segment)) ||
      paths.some((pattern) => pattern.test(normalized)) ||
      names.some((pattern) => pattern.test(name)),
  );
  return rule?.reason ?? null;
}
