// Reduces a Bash command to the parts the shell will execute, so a guard can
// match commands without tripping over text that only *mentions* them (commit
// messages, PR bodies, heredocs fed to `cat`).
//
// Conservative by design: if the remaining text runs another shell or an
// interpreter (bash -c, sh, eval, xargs, node -e, a pipe into sh, …), quoted
// text may be executed after all, so the original command is returned as is.

const INTERPRETER =
  /(^|[\s;|&(`])(bash|sh|zsh|dash|ksh|fish|eval|exec|source|xargs|env|sudo|parallel|watch|node|python3?|perl|ruby|deno|bun)(?=[\s;|&)`]|$)|(^|[\s;|&(])\.\s/;

// Heredoc bodies: `<<EOF`, `<<-EOF`, `<<'EOF'`, `<<"EOF"`; the line holding the
// operator stays, the body and the terminator go.
const HEREDOC = /(<<-?[ \t]*(['"]?)([\w-]+)\2)([^\n]*)\n[\s\S]*?\n[ \t]*\3[ \t]*(?=\n|$)/g;

// Inside double quotes only command substitutions execute; keep just those.
function keepSubstitutions(body) {
  const parts = [...body.matchAll(/\$\(([^()]*(?:\([^()]*\)[^()]*)*)\)|`([^`]*)`/g)].map((m) => m[1] ?? m[2]);
  return parts.length > 0 ? `"$(${parts.join(' ; ')})"` : '""';
}

export function executableText(command) {
  let text = command.replaceAll(HEREDOC, '$1$4');
  text = text.replaceAll(/"((?:[^"\\]|\\.)*)"/g, (_, body) => keepSubstitutions(body));
  text = text.replaceAll(/'[^']*'/g, "''");
  return INTERPRETER.test(text) ? command : text;
}

// Splits into simple commands so `git status && git push -f` is checked per part.
export function segments(text) {
  return text
    .split(/&&|\|\||[;|\n]|\$\(|[()`]/)
    .map((s) => s.trim())
    .filter(Boolean);
}
