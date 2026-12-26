// The description of a Jira issue (Atlassian Document Format) → Markdown.
// Formatting without a Markdown form (colors, underline) becomes plain text;
// content without one (pictures, macros) is left out and named, so that the
// form can say so. Characters such as `*` in the text are not escaped: the
// owner and the agents read the source, and `snake_case` must stay as it is.

/** Deeper content is left out, so a hostile document cannot exhaust the stack. */
const MAX_DEPTH = 40;

const LEFT_OUT = {
  media: 'image or attachment',
  mediaGroup: 'image or attachment',
  mediaSingle: 'image or attachment',
  mediaInline: 'image or attachment',
  extension: 'macro',
  inlineExtension: 'macro',
  bodiedExtension: 'macro',
};

const childrenOf = (node) => (Array.isArray(node?.content) ? node.content : []);
const textOf = (value) => (typeof value === 'string' ? value : '');
const indent = (text, prefix) => text.replace(/\n(?=[^\n])/g, `\n${prefix}`);
const quote = (text) => text && text.split('\n').map((line) => (line === '' ? '>' : `> ${line}`)).join('\n');

/** A run of backticks that the text does not contain, at least `min` long. */
function fenceFor(text, min) {
  const longest = (text.match(/`+/g) ?? []).reduce((max, run) => Math.max(max, run.length), 0);
  return '`'.repeat(longest < min ? min : longest + 1);
}

function safeHref(href) {
  if (typeof href !== 'string' || !URL.canParse(href)) return null;
  const url = new URL(href);
  return ['http:', 'https:', 'mailto:'].includes(url.protocol) ? url.href : null;
}

/** Puts marks around the text and leaves its outer spaces outside: `** a**` is not bold. */
function wrap(text, before, after = before) {
  const inner = text.trim();
  if (inner === '') return text;
  const start = text.length - text.trimStart().length;
  return `${text.slice(0, start)}${before}${inner}${after}${text.slice(start + inner.length)}`;
}

function markedText(node) {
  const text = textOf(node.text);
  const marks = new Map((Array.isArray(node.marks) ? node.marks : []).map((mark) => [mark?.type, mark]));
  let result = text;
  if (marks.has('code')) {
    const fence = fenceFor(text, 1);
    const space = /^`|`$/.test(text) ? ' ' : '';
    result = wrap(text, `${fence}${space}`, `${space}${fence}`);
  }
  if (marks.has('strike')) result = wrap(result, '~~');
  if (marks.has('em')) result = wrap(result, '*');
  if (marks.has('strong')) result = wrap(result, '**');
  const href = safeHref(marks.get('link')?.attrs?.href);
  if (href) {
    // An address that is its own text needs no brackets.
    result = text === href || `${text}/` === href ? text : wrap(result, '[', `](${href.replaceAll('(', '%28').replaceAll(')', '%29')})`);
  }
  return result;
}

function dateText(timestamp) {
  const date = new Date(Number(timestamp));
  return Number.isNaN(date.getTime()) ? '' : date.toISOString().slice(0, 10);
}

/**
 * @param {{ type: 'doc', content: unknown[] }} document
 * @returns {{ markdown: string, leftOut: string[] }} `leftOut` names each kind of content that is not in the text.
 */
export function adfToMarkdown(document) {
  const leftOut = new Set();

  function skip(node) {
    leftOut.add(LEFT_OUT[node?.type] ?? (textOf(node?.type) || 'unknown content'));
    return '';
  }

  function inline(nodes) {
    return nodes
      .map((node) => {
        const attrs = node?.attrs ?? {};
        switch (node?.type) {
          case 'text':
            return markedText(node);
          case 'hardBreak':
            return '\n';
          case 'mention':
          case 'status':
            return textOf(attrs.text) || skip(node);
          case 'emoji':
            return textOf(attrs.text) || textOf(attrs.shortName) || skip(node);
          case 'date':
            return dateText(attrs.timestamp) || skip(node);
          case 'inlineCard':
            return safeHref(attrs.url) ?? skip(node);
          default:
            return skip(node);
        }
      })
      .join('');
  }

  function list(node, depth, markerOf) {
    const items = childrenOf(node).map((item, index) => {
      // A nested task list is a sibling of the items it belongs to.
      if (item?.type === node.type) return `  ${indent(block(item, depth + 1), '  ')}`;
      const marker = markerOf(item, index);
      const isInline = item?.type === 'taskItem' || item?.type === 'decisionItem';
      const text = isInline ? inline(childrenOf(item)) : blocks(childrenOf(item), depth + 1, '\n');
      return `${marker} ${indent(text, ' '.repeat(marker.startsWith('- [') ? 2 : marker.length + 1))}`;
    });
    return items.join('\n');
  }

  function table(node, depth) {
    const rows = childrenOf(node).map((row) =>
      childrenOf(row).map((cell) =>
        blocks(childrenOf(cell), depth + 1, ' ')
          .replaceAll('|', String.raw`\|`)
          .split('\n')
          .map((part) => part.trim())
          .filter(Boolean)
          .join(' '),
      ),
    );
    const width = rows.reduce((max, row) => Math.max(max, row.length), 0);
    if (width === 0) return '';
    const line = (cells) => `| ${Array.from({ length: width }, (_, index) => cells[index] ?? '').join(' | ')} |`;
    // Markdown has no table without a header: the first row is one.
    return [line(rows[0]), line(Array.from({ length: width }, () => '---')), ...rows.slice(1).map(line)].join('\n');
  }

  function block(node, depth) {
    if (depth > MAX_DEPTH) {
      leftOut.add('deeply nested content');
      return '';
    }
    const attrs = node?.attrs ?? {};
    const children = childrenOf(node);
    switch (node?.type) {
      case 'paragraph':
        return inline(children);
      case 'heading':
        return `${'#'.repeat(Math.min(6, Math.max(1, Number(attrs.level) || 1)))} ${inline(children)}`;
      case 'bulletList':
        return list(node, depth, () => '-');
      case 'orderedList':
        return list(node, depth, (_item, index) => `${(Number.isInteger(attrs.order) ? attrs.order : 1) + index}.`);
      case 'taskList':
        return list(node, depth, (item) => (item?.attrs?.state === 'DONE' ? '- [x]' : '- [ ]'));
      case 'decisionList':
        return list(node, depth, () => '-');
      case 'codeBlock': {
        const code = children.map((child) => textOf(child?.text)).join('');
        const fence = fenceFor(code, 3);
        return `${fence}${textOf(attrs.language).replace(/[^\w+#.-]/g, '')}\n${code}\n${fence}`;
      }
      case 'blockquote':
      case 'panel':
        return quote(blocks(children, depth + 1));
      case 'expand':
      case 'nestedExpand': {
        const title = textOf(attrs.title).trim();
        return [title && `**${title}**`, blocks(children, depth + 1)].filter(Boolean).join('\n\n');
      }
      case 'layoutSection':
      case 'layoutColumn':
        return blocks(children, depth + 1);
      case 'rule':
        return '---';
      case 'table':
        return table(node, depth);
      case 'blockCard':
      case 'embedCard':
        return safeHref(attrs.url) ?? skip(node);
      default:
        return skip(node);
    }
  }

  function blocks(nodes, depth, separator = '\n\n') {
    return nodes
      .map((node) => block(node, depth))
      .filter((text) => text.trim() !== '')
      .join(separator);
  }

  return { markdown: blocks(document.content, 0).trim(), leftOut: [...leftOut] };
}
