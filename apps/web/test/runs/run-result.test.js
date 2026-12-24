// @vitest-environment jsdom
import { EXECUTION_LIMITS } from '@devpilot/contracts';
import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { RunResult } from '../../src/features/runs/components/run-result.js';
import { FORMAT_LIMITS } from '../../src/features/runs/result-markdown.js';

const show = (result) => render(<RunResult result={result} />).container;
/** The text with its line breaks, which `textContent` leaves out. */
const textWithBreaks = (view) => {
  for (const br of view.querySelectorAll('br')) br.replaceWith('⏎');
  return view.textContent.replaceAll('\n', '');
};

describe('RunResult', () => {
  it('formats paragraphs, headings, lists, emphasis, code and tables', () => {
    const view = show(
      '# Done\n\nI *changed* **two** files, `a.js` too.\n\n- one\n  - inner\n- two\n\n3. third\n\n```js\nconst x = 1;\n```\n\n| a | b |\n|---|--:|\n| 1 | 2 |',
    );
    expect(view.querySelector('h3').textContent).toBe('Done');
    expect(view.querySelector('em').textContent).toBe('changed');
    expect(view.querySelector('strong').textContent).toBe('two');
    expect(view.querySelector('p code').textContent).toBe('a.js');
    expect(view.querySelector('ul ul li').textContent).toBe('inner');
    expect(view.querySelector('ol').getAttribute('start')).toBe('3');
    expect(view.querySelector('pre code').textContent).toBe('const x = 1;\n');
    expect([...view.querySelectorAll('td')].map((cell) => cell.textContent)).toEqual(['1', '2']);
  });

  it('keeps the headings below the heading of the block', () => {
    const view = show('# a\n\n## b\n\n### c\n\n#### d\n\n##### e\n\n###### f');
    expect([...view.querySelectorAll('h1,h2,h3,h4,h5,h6')].map((heading) => heading.tagName)).toEqual(['H3', 'H4', 'H5', 'H6', 'H6', 'H6']);
  });

  it('keeps the line breaks of a result without Markdown', () => {
    expect(textWithBreaks(show('First line.\nSecond line.\r\nThird line.'))).toBe('First line.⏎Second line.⏎Third line.');
    expect(show('One.\n\nTwo.').querySelectorAll('p')).toHaveLength(2);
  });

  it.each([
    ['an image', '![secret](https://evil.example/?q=secret)'],
    ['an image reference', '![a][pic]\n\n[pic]: https://evil.example/pic'],
    ['an image in a link', '[![a](https://evil.example/i)](https://evil.example/l)'],
    ['raw HTML', '<img src="https://evil.example/x" onerror="alert(1)">'],
    ['HTML inside a sentence', 'Use <b onclick="x()">this</b> <!-- hidden --> now'],
    ['HTML in a list', '- <iframe src="https://evil.example"></iframe>'],
    ['a reference link', '[text][ref]\n\n[ref]: https://evil.example/ref "Title"'],
    ['a footnote', 'Text[^1]\n\n[^1]: A note.'],
    ['a quote', '> quoted ![a](https://evil.example/q)'],
    ['a line', '---'],
    ['struck text', 'about ~~5~~ files'],
  ])('shows the source of %s and renders nothing of it', (_case, source) => {
    const view = show(source);
    expect(view.querySelector('a, img, iframe, b, blockquote, hr, del, sup, section, input, [src], [href], [id], [onclick]')).toBeNull();
    for (const line of source.replace(/^- /, '').split('\n').filter(Boolean)) {
      // The image in a link keeps its own source, followed by the address of the link.
      const expected = line.startsWith('[![') ? '![a](https://evil.example/i) (https://evil.example/l)' : line;
      expect(view.textContent).toContain(expected);
    }
  });

  it.each([
    ['[docs](https://example.com/a?b=c)', 'docs (https://example.com/a?b=c)'],
    ['[https://good.example](https://evil.example/)', 'https://good.example (https://evil.example/)'],
    ['[x](javascript:alert(1))', 'x (javascript:alert(1))'],
    ['[x](https://example.com "A title")', 'x (https://example.com "A title")'],
    ['[**b** `c`](/tasks)', 'b c (/tasks)'],
    ['<https://example.com/a>', 'https://example.com/a'],
    ['see https://example.com/a now', 'see https://example.com/a now'],
    ['see www.example.com now', 'see www.example.com now'],
    ['ask me@example.com now', 'ask me@example.com now'],
  ])('shows the link %s with its full address, not clickable', (source, expected) => {
    const view = show(source);
    expect(view.textContent).toBe(expected);
    expect(view.querySelector('a')).toBeNull();
  });

  it('shows the marks of a task list as text', () => {
    const view = show('- [x] done\n- [ ] open\n\n  more');
    expect(view.querySelector('input')).toBeNull();
    expect([...view.querySelectorAll('li p')].map((item) => item.textContent)).toEqual(['[x] done', '[ ] open', 'more']);
  });

  it('spells out hidden characters, also in code, in addresses and when written as an entity', () => {
    const view = show('a\u202Eb `c\u200Bd` &#x202E;e [l](https://example.com/&#x200B;x)\n\n```\nf\u2066g\n```');
    expect(view.querySelector('p').textContent).toBe('a⟨U+202E⟩b c⟨U+200B⟩d ⟨U+202E⟩e l (https://example.com/⟨U+200B⟩x)');
    expect(view.querySelector('pre').textContent).toBe('f⟨U+2066⟩g\n');
  });

  it.each([
    ['of the greatest length', '**a** b\n'.repeat(EXECUTION_LIMITS.RESULT_MAX / 8)],
    ['with very many marks', '*a_'.repeat(3000)],
    ['with a line that opens very many lists', `a\n\n${'- '.repeat(1000)}end`],
  ])('shows a result %s as it was written', (_case, source) => {
    const view = show(source);
    expect(view.querySelector('strong, em, ul')).toBeNull();
    expect(view.textContent).toContain('shown as it was written');
    expect(view.lastElementChild.textContent).toBe(source);
  });

  it('spells out hidden characters in a result that is too long to format', () => {
    const view = show(`a\u202Eb${' c'.repeat(FORMAT_LIMITS.CHARACTERS)}`);
    expect(view.lastElementChild.textContent).toMatch(/^a⟨U\+202E⟩b c c/);
  });

  it('formats a result up to the limit', () => {
    const start = '**a** ';
    expect(show(start.padEnd(FORMAT_LIMITS.CHARACTERS, 'b')).querySelector('strong')).not.toBeNull();
    expect(show(start.padEnd(FORMAT_LIMITS.CHARACTERS + 1, 'b')).querySelector('strong')).toBeNull();
  });

  it('shows the source of a table that would get far more cells than were written', () => {
    const view = show(`${'a|'.repeat(1000)}\n${'-|'.repeat(1000)}${'\nb'.repeat(1000)}`);
    expect(view.querySelector('table')).toBeNull();
    expect(view.textContent).toContain('a|a|a');
  });

  it('shows the source of what is nested too deeply', () => {
    const source = Array.from({ length: 40 }, (_, level) => `${'  '.repeat(level)}- level ${level}`).join('\n');
    const view = show(source);
    expect(view.querySelectorAll('ul').length).toBeGreaterThan(1);
    expect(view.querySelectorAll('ul').length).toBeLessThanOrEqual(FORMAT_LIMITS.DEPTH);
    expect(view.textContent).toContain('- level 39');
  });
});
