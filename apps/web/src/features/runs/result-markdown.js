// Which Markdown of an agent's answer is formatted (issue #191). The answer is
// untrusted text: it can repeat what the agent has read, and a file of the
// project can tell the agent what to write. So this is an allowlist, and
// everything else stays visible as it was written.
import { visibleText } from './run-display.js';

/**
 * Parsing blocks the page: 100,000 characters take seconds, and some input
 * takes far longer than its length suggests. Beyond these limits an answer is
 * shown as it was written.
 */
export const FORMAT_LIMITS = Object.freeze({ CHARACTERS: 10_000, MARKERS: 2000, TABLE_CELLS: 5000, DEPTH: 20 });

const MARKERS = /[*_~[\]>]/g;
/** A line that opens more lists and quotes than `DEPTH`, one inside the other ("- - - text"). */
const DEEP_LINE = new RegExp(String.raw`^(?:[ \t]*(?:[-+*>]|\d{1,9}[.)])[ \t]){${FORMAT_LIMITS.DEPTH + 1}}`, 'm');

/** Whether the answer is short and simple enough to be formatted while the page waits. */
export function canFormat(text) {
  return (
    text.length <= FORMAT_LIMITS.CHARACTERS &&
    (text.match(MARKERS)?.length ?? 0) <= FORMAT_LIMITS.MARKERS &&
    !DEEP_LINE.test(text)
  );
}

/** Nodes that are formatted; links are shown with their address (below). */
const FORMATTED = new Set([
  'paragraph', 'heading', 'list', 'listItem', 'emphasis', 'strong', 'inlineCode', 'code', 'table', 'tableRow', 'tableCell',
  'text', 'break',
]);
/** Nodes that stand where a paragraph can; their source needs one around it. */
const BLOCKS = new Set(['blockquote', 'definition', 'footnoteDefinition', 'heading', 'list', 'paragraph', 'table', 'thematicBreak']);

const text = (value) => ({ type: 'text', value });

/** Text whose line breaks stay, which Markdown would turn into spaces. */
const lines = (value) =>
  // Again after parsing: `&#x202E;` is a hidden character only now.
  visibleText(value).split('\n').flatMap((line, index) => (index === 0 ? [text(line)] : [{ type: 'break' }, text(line)]));

const textOf = (node) => node.value ?? (node.children ?? []).map(textOf).join('');

/** The number of cells the page would get: every row is filled up to the width of the header. */
const cellsOf = (table) => table.children.length * table.children[0].children.length;

/**
 * remark plugin: leaves only what may be formatted. No node with an address
 * is left, so nothing can be loaded or opened. Use it after `remark-gfm`.
 */
export function remarkResult() {
  return (tree, file) => {
    const source = String(file.value);
    // The nodes of an address without markup ("www.example.com") can have no position.
    const sourceOf = (node) =>
      node.position ? source.slice(node.position.start.offset, node.position.end.offset) : textOf(node);

    function asWritten(node, parent) {
      const written = lines(sourceOf(node));
      const isBlock = BLOCKS.has(node.type) || (node.type === 'html' && ['root', 'listItem'].includes(parent.type));
      return isBlock ? [{ type: 'paragraph', children: written }] : written;
    }

    /** The text of a link, then its full address, unless the text is the address. */
    function link(node, depth) {
      const shown = textOf(node);
      const children = childrenOf(node, depth);
      if (shown === node.url || shown === sourceOf(node)) return children;
      const title = node.title ? ` "${node.title}"` : '';
      return [...children, ...lines(` (${node.url}${title})`)];
    }

    function convert(node, parent, depth) {
      if (depth > FORMAT_LIMITS.DEPTH) return asWritten(node, parent);
      if (node.type === 'link') return link(node, depth);
      if (!FORMATTED.has(node.type)) return asWritten(node, parent);
      if (node.type === 'table' && cellsOf(node) > FORMAT_LIMITS.TABLE_CELLS) return asWritten(node, parent);
      if (node.type === 'text') return lines(node.value);
      if (typeof node.value === 'string') return [{ ...node, value: visibleText(node.value) }];
      if (!node.children) return [node];
      return [{ ...node, ...listItemState(node), children: childrenOf(node, depth) }];
    }

    const childrenOf = (node, depth) => {
      const children = node.children.flatMap((child) => convert(child, node, depth + 1));
      if (typeof node.checked !== 'boolean') return children;
      // A task list: its mark is text, not a form field of the page.
      const mark = text(node.checked ? '[x] ' : '[ ] ');
      const [head, ...rest] = children;
      return head?.type === 'paragraph' ? [{ ...head, children: [mark, ...head.children] }, ...rest] : [mark, ...children];
    };

    return { ...tree, children: childrenOf(tree, 0) };
  };
}

const listItemState = (node) => (node.type === 'listItem' ? { checked: null } : {});
