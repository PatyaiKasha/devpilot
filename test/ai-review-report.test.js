import { describe, expect, it } from 'vitest';
import { MARKER, formatReview } from '../scripts/github/ai-review-report.js';

describe('formatReview', () => {
  it('passes when verdict is pass and blocking is empty', () => {
    const input = JSON.stringify({
      verdict: 'pass',
      summary: 'Looks good and matches the API contract.',
      blocking: [],
      suggestions: ['Consider extracting a helper for clarity.'],
    });
    const res = formatReview(input);
    expect(res.pass).toBe(true);
    expect(res.markdown.startsWith(MARKER)).toBe(true);
    expect(res.markdown).toContain('AI Review: PASS');
    expect(res.markdown).toContain('Looks good and matches the API contract.');
    expect(res.markdown).toContain('Consider extracting a helper for clarity.');
  });

  it('fails when verdict is block and lists blocking items', () => {
    const input = JSON.stringify({
      verdict: 'block',
      summary: 'Found a bug in validation.',
      blocking: [
        { file: 'apps/api/src/index.js', line: 42, problem: 'Missing actor scope filter' },
        { file: 'packages/contracts/src/project.js', problem: 'Schema must use z.strictObject' },
      ],
      suggestions: [],
    });
    const res = formatReview(input);
    expect(res.pass).toBe(false);
    expect(res.markdown.startsWith(MARKER)).toBe(true);
    expect(res.markdown).toContain('AI Review: BLOCK');
    expect(res.markdown).toContain('`apps/api/src/index.js:42`: Missing actor scope filter');
    expect(res.markdown).toContain('`packages/contracts/src/project.js`: Schema must use z.strictObject');
  });

  it('fails on missing, empty, or malformed input', () => {
    for (const bad of ['', '   ', 'not-json', '{}', '{"verdict":"maybe"}', null, undefined]) {
      const res = formatReview(bad);
      expect(res.pass).toBe(false);
      expect(res.markdown.startsWith(MARKER)).toBe(true);
      expect(res.markdown).toContain('AI review produced no verdict');
    }
  });
});
