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
