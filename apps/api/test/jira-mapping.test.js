// Jira issue → values of the task form (contract §7.11): the description, the
// limits and the notes. All data is invented.
import { createTaskInputSchema } from '@devpilot/contracts';
import { describe, expect, it } from 'vitest';

import { adfToMarkdown } from '../src/modules/jira/adf-to-markdown.js';
import { toJiraImport } from '../src/modules/jira/jira.mapper.js';
import { parseIssueKey } from '../src/modules/jira/jira.service.js';

const SITE = 'https://example.atlassian.net';
const text = (value, ...marks) => ({ type: 'text', text: value, marks: marks.map((mark) => (typeof mark === 'string' ? { type: mark } : mark)) });
const link = (href) => ({ type: 'link', attrs: { href } });
const node = (type, content, attrs) => ({ type, content, attrs });
const p = (...content) => node('paragraph', content.map((item) => (typeof item === 'string' ? text(item) : item)));
const li = (...content) => node('listItem', content);
const convert = (...content) => adfToMarkdown({ type: 'doc', content });
const markdown = (...content) => convert(...content).markdown;

describe('adfToMarkdown', () => {
  it('converts paragraphs, headings, rules and line breaks', () => {
    expect(markdown(node('heading', [text('Goal')], { level: 2 }), p('One', { type: 'hardBreak' }, 'two'), node('rule'), p(), p('End'))).toBe(
      '## Goal\n\nOne\ntwo\n\n---\n\nEnd',
    );
  });

  it('converts marks, and keeps spaces outside of them', () => {
    expect(markdown(p(text('bold ', 'strong'), text('it', 'em'), ' ', text('old', 'strike'), ' ', text('both', 'strong', 'em')))).toBe(
      '**bold** *it* ~~old~~ ***both***',
    );
    expect(markdown(p(text('red', { type: 'textColor', attrs: { color: '#f00' } }), ' snake_case'))).toBe('red snake_case');
    expect(markdown(p(text('a`b', 'code'), ' ', text('`', 'code')))).toBe('``a`b`` `` ` ``');
  });

  it('keeps web and mail links only', () => {
    expect(markdown(p(text('docs', link('https://example.org/a_(b)'))))).toBe('[docs](https://example.org/a_%28b%29)');
    expect(markdown(p(text('https://example.org/', link('https://example.org/'))))).toBe('https://example.org/');
    expect(markdown(p(text('click', link('javascript:alert(1)'))))).toBe('click');
  });

  it('converts nested lists, tasks and decisions', () => {
    const nested = node('bulletList', [li(p('a'), node('orderedList', [li(p('b')), li(p('c'))], { order: 3 })), li(p('d'))]);
    expect(markdown(nested)).toBe('- a\n  3. b\n  4. c\n- d');
    const tasks = node('taskList', [
      node('taskItem', [text('done')], { state: 'DONE' }),
      node('taskList', [node('taskItem', [text('open')], { state: 'TODO' })]),
    ]);
    expect(markdown(tasks)).toBe('- [x] done\n  - [ ] open');
    expect(markdown(node('decisionList', [node('decisionItem', [text('yes')])]))).toBe('- yes');
  });

  it('converts code with a fence that the code cannot close', () => {
    expect(markdown(node('codeBlock', [text('a\n```\nb')], { language: 'js' }))).toBe('````js\na\n```\nb\n````');
  });

  it('converts quotes, panels, expands and tables', () => {
    expect(markdown(node('panel', [p('one'), p('two')]))).toBe('> one\n>\n> two');
    expect(markdown(node('expand', [p('inside')], { title: 'More' }))).toBe('**More**\n\ninside');
    const cell = (...content) => node('tableCell', content);
    const table = node('table', [node('tableRow', [cell(p('h1')), cell(p('h2'))]), node('tableRow', [cell(p('a|b'), p('c'))])]);
    expect(markdown(table)).toBe(String.raw`| h1 | h2 |` + '\n| --- | --- |\n' + String.raw`| a\|b c |  |`);
  });

  it('converts mentions, dates, states, emoji and cards', () => {
    const inline = [
      node('mention', undefined, { text: '@Ann' }),
      node('date', undefined, { timestamp: '1798675200000' }),
      node('status', undefined, { text: 'DONE' }),
      node('emoji', undefined, { shortName: ':smile:' }),
      node('inlineCard', undefined, { url: 'https://example.org/x' }),
    ];
    expect(markdown(p(...inline.flatMap((item) => [item, ' '])))).toBe('@Ann 2026-12-31 DONE :smile: https://example.org/x');
  });

  it('names what it leaves out, once each, and never fails on unknown content', () => {
    const { markdown: result, leftOut } = convert(
      p('Before'),
      node('mediaSingle', [node('media')]),
      node('mediaGroup', []),
      node('extension', undefined, { extensionKey: 'toc' }),
      node('futureBlock', [p('x')]),
      p(node('inlineCard', undefined, { url: 'javascript:alert(1)' })),
      null,
      'text',
      p('After'),
    );
    expect(result).toBe('Before\n\nAfter');
    expect(leftOut).toEqual(['image or attachment', 'macro', 'futureBlock', 'inlineCard', 'unknown content']);
  });

  it('survives a document that is nested thousands of levels deep', () => {
    let deep = p('bottom');
    for (let level = 0; level < 5000; level += 1) deep = node('blockquote', [deep]);
    expect(convert(deep, p('End'))).toEqual({ markdown: 'End', leftOut: ['deeply nested content'] });
  });
});

describe('toJiraImport', () => {
  const issue = (overrides) => ({ key: 'ABC-1', summary: 'Title', ...overrides });
  const codes = (result) => result.notes.map(({ code }) => code);

  it('needs only a key and a title', () => {
    expect(toJiraImport(issue({ description: null, priority: null, duedate: null, labels: null }), SITE)).toEqual({
      task: { title: 'Title', description: null, priority: 'medium', dueDate: null, labels: [], jiraUrl: `${SITE}/browse/ABC-1` },
      notes: [],
    });
  });

  it('keeps text at the limit and cuts longer text with a note', () => {
    const atLimit = toJiraImport(issue({ summary: 'x'.repeat(200), description: { content: [p('y'.repeat(10_000))] } }), SITE);
    expect(atLimit.notes).toEqual([]);
    const { task, notes } = toJiraImport(issue({ summary: `${'x'.repeat(198)}😀😀`, description: { content: [p('y'.repeat(10_001))] } }), SITE);
    expect(notes).toEqual([{ code: 'title_cut', details: [] }, { code: 'description_cut', details: [] }]);
    expect(task.title).toBe(`${'x'.repeat(198)}…`);
    expect(task.description).toHaveLength(10_000);
    expect(createTaskInputSchema.safeParse(task).success).toBe(true);
  });

  it.each([
    ['Highest', 'urgent'],
    ['HIGH', 'high'],
    ['Medium', 'medium'],
    ['Lowest', 'low'],
  ])('priority %s → %s', (name, priority) => {
    const result = toJiraImport(issue({ priority: { name } }), SITE);
    expect(result.task.priority).toBe(priority);
    expect(result.notes).toEqual([]);
  });

  it('says when it does not know the priority', () => {
    const result = toJiraImport(issue({ priority: { name: 'Now!' } }), SITE);
    expect(result.task.priority).toBe('medium');
    expect(result.notes).toEqual([{ code: 'priority_unknown', details: ['Now!'] }]);
  });

  it('leaves out labels that a task cannot have, and names them', () => {
    const labels = ['a,b', 'l'.repeat(51), 'same', 'same', ...Array.from({ length: 20 }, (_, index) => `l${index}`)];
    const result = toJiraImport(issue({ labels }), SITE);
    expect(result.task.labels).toHaveLength(20);
    expect(result.task.labels.slice(0, 2)).toEqual(['same', 'l0']);
    expect(result.notes).toEqual([{ code: 'labels_left_out', details: ['a,b', 'l'.repeat(51), 'l19'] }]);
  });

  it('names the content that is missing from the description', () => {
    expect(codes(toJiraImport(issue({ description: { content: [node('mediaSingle', [])] } }), SITE))).toEqual(['description_incomplete']);
  });
});

describe('parseIssueKey', () => {
  it.each([
    ['ABC-123', 'ABC-123'],
    [' abc-123 ', 'ABC-123'],
    ['A_1B-9', 'A_1B-9'],
    [`${SITE}/browse/ABC-123`, 'ABC-123'],
    [`${SITE}/browse/ABC-123/?focusedCommentId=1#x`, 'ABC-123'],
    [`${SITE}/jira/software/projects/ABC/boards/1?selectedIssue=ABC-7`, 'ABC-7'],
  ])('%s', (value, key) => {
    expect(parseIssueKey(value, SITE)).toBe(key);
  });

  it.each([
    '123',
    'ABC-0',
    'ABC-1/../../x',
    '../ABC-1',
    'https://other.atlassian.net/browse/ABC-1',
    'http://example.atlassian.net/browse/ABC-1',
    'https://example.atlassian.net.example.org/browse/ABC-1',
    'https://example.atlassian.net@example.org/browse/ABC-1',
    `${SITE}/wiki/ABC-1`,
    `${SITE}/browse/ABC-1%2F..`,
    SITE,
  ])('refuses %s', (value) => {
    expect(parseIssueKey(value, SITE)).toBeNull();
  });
});
