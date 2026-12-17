import { SEARCH_LIMITS, searchResultUrl } from '@devpilot/contracts';

const ELLIPSIS = '…';

/**
 * Markdown source → plain text, for knowledge excerpts: drops code fences,
 * images, HTML tags, heading/quote/list markers and emphasis, keeps link and
 * inline-code text. Not a Markdown renderer: an excerpt only has to read as
 * plain text, never as markup.
 *
 * @param {string} markdown
 */
export function markdownToPlainText(markdown) {
  return markdown
    .replace(/^\s*(```|~~~)[^\n]*$/gm, ' ') // code fence lines (the code itself stays)
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1') // images → alt text
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1') // links → text
    .replace(/<[^>]*>/g, ' ') // HTML tags
    .replace(/^\s{0,3}(#{1,6}\s+|>\s?|[-*+]\s+|\d+[.)]\s+)/gm, '') // block markers
    .replace(/^\s*([-*_]\s*){3,}$/gm, ' ') // horizontal rules
    .replace(/(\*\*|__|\*|_|~~|`)/g, ''); // emphasis and inline code markers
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
