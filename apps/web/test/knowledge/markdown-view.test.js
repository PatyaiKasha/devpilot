// @vitest-environment jsdom
import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { MarkdownView } from '../../src/features/knowledge/components/markdown-view.js';

const renderMarkdown = (content) => render(<MarkdownView content={content} />).container;

describe('MarkdownView', () => {
  it('renders Markdown with GFM tables and task lists, headings one level below the page title', () => {
    const view = renderMarkdown(
      '# Rules\n\nUse **ESM**.\n\n- [x] lint\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\n```js\nconst x = 1;\n```',
    );
    expect(view.querySelector('h1')).toBeNull();
    expect(view.querySelector('h2').textContent).toBe('Rules');
    expect(view.querySelector('strong').textContent).toBe('ESM');
    expect(view.querySelector('table td').textContent).toBe('1');
    expect(view.querySelector('input[type="checkbox"]').checked).toBe(true);
    expect(view.querySelector('pre code').textContent).toBe('const x = 1;\n');
  });

  it('does not render raw HTML from the source', () => {
    const view = renderMarkdown(
      'Before\n\n<script>window.pwned = true</script>\n\n<img src="x" onerror="window.pwned = true">\n\n<iframe src="https://evil.example"></iframe>\n\nAfter <b onclick="x()">bold</b>',
    );
    expect(view.querySelector('script, img, iframe, b')).toBeNull();
    expect(view.querySelector('[onerror], [onclick]')).toBeNull();
    expect(view.textContent).toContain('Before');
    expect(view.textContent).toContain('After');
    expect(window.pwned).toBeUndefined();
  });

  it('drops unsafe link and image URLs and keeps safe ones', () => {
    const view = renderMarkdown(
      '[js](javascript:alert(1)) [data](data:text/html;base64,PHNjcmlwdD4=) [vb](vbscript:msgbox) [ok](https://example.com/docs) [rel](/knowledge)\n\n![img](javascript:alert(1))',
    );
    const hrefs = [...view.querySelectorAll('a')].map((link) => link.getAttribute('href'));
    expect(hrefs.filter((href) => href && /^(javascript|data|vbscript):/i.test(href))).toEqual([]);
    expect(hrefs).toContain('https://example.com/docs');
    expect(hrefs).toContain('/knowledge');
    const image = view.querySelector('img');
    expect(image === null || !/^javascript:/i.test(image.getAttribute('src') ?? '')).toBe(true);
  });

  it.each([
    ['mixed case', '[x](JaVaScRiPt:alert(1))'],
    ['leading whitespace', '[x]( javascript:alert(1))'],
    ['an encoded scheme', '[x](&#106;avascript:alert(1))'],
    ['a tab inside the scheme', '[x](java&#9;script:alert(1))'],
    ['an autolink', '<javascript:alert(1)>'],
    ['a reference link', '[x][ref]\n\n[ref]: javascript:alert(1)'],
    ['an image reference', '![x][img]\n\n[img]: javascript:alert(1)'],
    ['a data URL image', '![x](data:image/svg+xml,<svg onload=alert(1)>)'],
  ])('leaves no script URL in the page for %s', (_case, source) => {
    const view = renderMarkdown(source);
    for (const element of view.querySelectorAll('[href], [src]')) {
      // Browsers ignore whitespace and control characters in a URL scheme.
      const raw = element.getAttribute('href') ?? element.getAttribute('src');
      const url = [...raw].filter((character) => character.charCodeAt(0) > 0x20).join('');
      expect(url).not.toMatch(/^(javascript|data|vbscript):/i);
    }
  });

  it('renders no raw SVG, style, form or event-handler markup', () => {
    const view = renderMarkdown(
      '<svg><script>window.pwned = true</script></svg>\n\n<style>body { display: none }</style>\n\n<form action="https://evil.example"><input name="password"></form>\n\n<a href="https://example.com" onmouseover="window.pwned = true">hover</a>\n\n<details open ontoggle="window.pwned = true">x</details>',
    );
    expect(view.querySelector('svg, script, style, form, input, details')).toBeNull();
    for (const element of view.querySelectorAll('*')) {
      expect([...element.attributes].filter((attribute) => attribute.name.startsWith('on'))).toEqual([]);
    }
    expect(window.pwned).toBeUndefined();
  });

  it('opens external links in a new tab without the opener', () => {
    const view = renderMarkdown('[out](https://example.com) [in](/tasks)');
    const [out, inside] = view.querySelectorAll('a');
    expect(out.getAttribute('target')).toBe('_blank');
    expect(out.getAttribute('rel')).toBe('noopener noreferrer');
    expect(inside.hasAttribute('target')).toBe(false);
  });

  it('prefixes ids from the document so they cannot clobber the page', () => {
    const view = renderMarkdown('Text[^1]\n\n[^1]: A note.');
    for (const element of view.querySelectorAll('[id]')) expect(element.id).toMatch(/^user-content-/);
  });
});
