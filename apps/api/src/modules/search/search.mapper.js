import { SEARCH_LIMITS, searchResultUrl } from '@devpilot/contracts';

const ELLIPSIS = '…';

/** Any text within one paragraph, as short as possible. */
const INLINE = String.raw`(?:[^\n]|\n(?!\s*\n))*?`;

/** A fenced code block; one without its closing fence runs to the end of the text. */
const CODE_FENCE = /^[ \t]*(`{3,}|~{3,})[^`\n]*(?:\n|(?![\s\S]))([\s\S]*?)(?:^[ \t]*\1[`~]*[ \t]*$|(?![\s\S]))/gm;
const INLINE_CODE = new RegExp(`(?<!\`)(\`+)(?!\`)(${INLINE}[^\`])\\1(?!\`)`, 'g');

/**
 * Pairs of emphasis markers that touch the text between them, longest first.
 * As in Markdown, `_` inside a word (`snake_case`) is not a marker.
 */
const EMPHASIS = [
  ...['~~', String.raw`\*\*\*`, String.raw`\*\*`, String.raw`\*`].map(
    (marker) => new RegExp(`${marker}(?=\\S)(${INLINE})(?<=\\S)${marker}`, 'g'),
  ),
  ...['___', '__', '_'].map(
    (marker) =>
      new RegExp(`(?<![\\p{L}\\p{N}_])${marker}(?=[^\\s_])(${INLINE})(?<=\\S)${marker}(?![\\p{L}\\p{N}_])`, 'gu'),
  ),
];

/**
 * Markdown source → plain text, for knowledge excerpts: drops code fences,
 * images, HTML tags, heading/quote/list markers and emphasis, keeps link text
 * and code unchanged. Not a Markdown renderer: an excerpt only has to read as
 * plain text, never as markup.
 *
 * @param {string} markdown
 */
export function markdownToPlainText(markdown) {
  // Code is set aside, so nothing below changes it. PostgreSQL text cannot
  // contain U+0000, so the placeholders never collide with the content.
  const code = [];
  const setAside = (match, fence, text) => `\0${code.push(text) - 1}\0`;

  const text = markdown
    .replace(CODE_FENCE, setAside)
    .replace(INLINE_CODE, setAside)
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1') // images → alt text
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1') // links → text
    .replace(/<[^>]*>/g, ' ') // HTML tags
    .replace(/^\s{0,3}(#{1,6}\s+|>\s?|[-*+]\s+|\d+[.)]\s+)/gm, '') // block markers
    .replace(/^\s*([-*_]\s*){3,}$/gm, ' '); // horizontal rules

  return EMPHASIS.reduce((result, pattern) => result.replace(pattern, '$1'), text)
    .split('\0')
    .map((part, index) => (index % 2 === 1 ? code[part] : part)) // every second part is a placeholder
    .join('');
}

/**
 * Text → excerpt (G-21): whitespace collapsed, `null` when nothing is left,
 * at most 200 characters, cut at a word boundary with `…` when longer. Never
 * splits a surrogate pair.
 *
 * @param {string | null} text
 */
export function toExcerpt(text) {
  const collapsed = (text ?? '').replace(/\s+/g, ' ').trim();
  if (!collapsed) return null;
  if (collapsed.length <= SEARCH_LIMITS.EXCERPT_MAX) return collapsed;

  let cut = collapsed.slice(0, SEARCH_LIMITS.EXCERPT_MAX - ELLIPSIS.length);
  const lastSpace = cut.lastIndexOf(' ');
  if (lastSpace >= cut.length / 2) cut = cut.slice(0, lastSpace);
  else if (/[\uD800-\uDBFF]$/.test(cut)) cut = cut.slice(0, -1);
  return `${cut.trimEnd()}${ELLIPSIS}`;
}

/**
 * Search row → search result DTO (contract §8.9, G-21). The knowledge
 * excerpt comes from the start of the Markdown content as plain text; the
 * other types' excerpts are their description. `url` is the result's
 * frontend address.
 *
 * @param {{ type: string, id: string, title: string, excerpt: string | null, updated_at: Date }} row
 */
export function toSearchResultDto(row) {
  const excerptSource = row.type === 'knowledge' && row.excerpt ? markdownToPlainText(row.excerpt) : row.excerpt;
  return {
    type: row.type,
    id: row.id,
    title: row.title,
    excerpt: toExcerpt(excerptSource),
    url: searchResultUrl(row.type, row.id),
    updatedAt: row.updated_at.toISOString(),
  };
}
