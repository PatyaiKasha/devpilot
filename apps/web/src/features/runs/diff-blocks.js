/** The kind of one line of a unified diff. Inside a hunk every content line starts with " ", "+", "-" or "\". */
function kindOf(line, inHunk) {
  if (line.startsWith('@@')) return 'hunk';
  if (!inHunk) return 'header';
  if (line.startsWith('+')) return 'added';
  if (line.startsWith('-')) return 'removed';
  return 'context';
}

/**
 * A unified diff as blocks of consecutive lines of one kind:
 * `[{ kind: 'header' | 'hunk' | 'added' | 'removed' | 'context', text }]`.
 * The texts joined with a line feed are the diff again: nothing is left out.
 *
 * Only the lines before the first hunk of a file are its header, so a changed
 * line such as "--- a" (shown as "---- a") is never taken for one.
 */
export function diffBlocks(diff) {
  const blocks = [];
  let inHunk = false;
  let lines = [];
  let current = null;
  const flush = () => {
    if (current !== null) blocks.push({ kind: current, text: lines.join('\n') });
    lines = [];
  };
  for (const line of diff.replace(/\n$/, '').split('\n')) {
    if (line.startsWith('diff --git ')) inHunk = false;
    const kind = kindOf(line, inHunk);
    if (kind === 'hunk') inHunk = true;
    if (kind !== current) {
      flush();
      current = kind;
    }
    lines.push(line);
  }
  flush();
  return blocks;
}
