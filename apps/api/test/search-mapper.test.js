// Search result mapping (contract §8.9, G-21): excerpts are plain text of
// at most 200 characters, the url is the frontend address.
import { searchResultSchema, SEARCH_TYPES } from '@devpilot/contracts';
import { describe, expect, it } from 'vitest';

import { markdownToPlainText, toExcerpt, toSearchResultDto } from '../src/modules/search/search.mapper.js';

const ID = '5ea4c000-0000-4000-8000-0000000000aa';

describe('toExcerpt', () => {
  it('collapses whitespace and gives null for nothing', () => {
    expect(toExcerpt('  a\n\n b\tc ')).toBe('a b c');
    expect(toExcerpt(null)).toBeNull();
    expect(toExcerpt(' \n\t ')).toBeNull();
  });

  it('keeps a text of exactly 200 characters', () => {
    const text = 'x'.repeat(200);
    expect(toExcerpt(text)).toBe(text);
  });

  it('cuts a longer text at a word boundary with an ellipsis, at most 200 characters', () => {
    const excerpt = toExcerpt('word '.repeat(60));
    expect(excerpt.length).toBeLessThanOrEqual(200);
    expect(excerpt).toMatch(/^(word )+word…$/);
  });

  it('cuts a text without spaces at 199 characters plus the ellipsis', () => {
    expect(toExcerpt('x'.repeat(500))).toBe(`${'x'.repeat(199)}…`);
  });

  it('never splits a surrogate pair', () => {
    const excerpt = toExcerpt(`${'x'.repeat(198)}😀${'y'.repeat(10)}`);
    expect(excerpt).toBe(`${'x'.repeat(198)}…`);
    expect(excerpt.length).toBeLessThanOrEqual(200);
  });
});

describe('markdownToPlainText', () => {
  it('strips markup and keeps the text', () => {
    const markdown = [
      '# Title',
      '> quoted **bold** and _em_',
      '- item with [a link](https://example.com) and `code`',
      '1. first',
      '![alt text](image.png)',
      '<div>html</div>',
      '```js',
      'const a = 1;',
      '```',
      '---',
    ].join('\n');
    expect(toExcerpt(markdownToPlainText(markdown))).toBe(
      'Title quoted bold and em item with a link and code first alt text html const a = 1;',
    );
  });

  it.each([
    ['inline code', 'Set `BACKUP_COPY_DIR` and `a * b * c`', 'Set BACKUP_COPY_DIR and a * b * c'],
    ['code between double backticks', 'Type ``a ` _b_`` here', 'Type a ` _b_ here'],
    ['a fenced block', '```sh\nexport MY_DIR=*.js\n# _note_\n```\nafter', 'export MY_DIR=*.js # _note_ after'],
    ['a fenced block without its end', 'before\n\n~~~\n_a_ **b**', 'before _a_ **b**'],
    ['words with underscores', 'snake_case_name, _private_field and имя_поля_тут', 'snake_case_name, _private_field and имя_поля_тут'],
    ['single asterisks and tildes', '2 * 3 * 4, 5*6 and ~~ alone', '2 * 3 * 4, 5*6 and ~~ alone'],
    ['markers in different paragraphs', 'a *b\n\nc* d', 'a *b c* d'],
  ])('keeps the characters of %s', (name, markdown, expected) => {
    expect(toExcerpt(markdownToPlainText(markdown))).toBe(expected);
  });

  it.each([
    ['*em*, **bold**, ***both*** and ~~gone~~', 'em, bold, both and gone'],
    ['_em_, __bold__, ___both___ (_x_)', 'em, bold, both (x)'],
    ['**bold with _em_ and `MY_VAR`**', 'bold with em and MY_VAR'],
    ['_snake_case in emphasis_', 'snake_case in emphasis'],
    ['**over\ntwo lines**', 'over two lines'],
  ])('removes the emphasis markers of %j', (markdown, expected) => {
    expect(toExcerpt(markdownToPlainText(markdown))).toBe(expected);
  });
});

describe('toSearchResultDto', () => {
  const row = (data) => ({
    type: 'projects',
    id: ID,
    title: 'Title',
    excerpt: null,
    updated_at: new Date('2026-12-10T09:00:00.000Z'),
    ...data,
  });

  it.each(SEARCH_TYPES)('maps a %s row to a valid result', (type) => {
    const dto = toSearchResultDto(row({ type, excerpt: 'Some text' }));
    expect(searchResultSchema.parse(dto)).toEqual(dto);
    expect(dto.updatedAt).toBe('2026-12-10T09:00:00.000Z');
  });

  it('turns knowledge Markdown into plain text, but not other descriptions', () => {
    expect(toSearchResultDto(row({ type: 'knowledge', excerpt: '**Bold** text' })).excerpt).toBe('Bold text');
    expect(toSearchResultDto(row({ type: 'tasks', excerpt: '**Bold** text' })).excerpt).toBe('**Bold** text');
  });
});
