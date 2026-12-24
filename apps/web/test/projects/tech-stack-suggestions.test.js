import { describe, expect, it } from 'vitest';

import { createProjectInputSchema } from '@devpilot/contracts';

import { COMMON_TECHNOLOGIES, techStackSuggestions } from '../../src/features/projects/tech-stack-suggestions.js';

describe('techStackSuggestions', () => {
  it('puts the names of the projects first, the most used before the others', () => {
    const suggestions = techStackSuggestions([{ techStack: ['Omarchy', 'Zod'] }, { techStack: ['Zod'] }]);
    expect(suggestions.slice(0, 2)).toEqual(['Zod', 'Omarchy']);
    expect(suggestions).toContain('JavaScript');
  });

  it('offers names that differ only in case once, as the projects mostly write them', () => {
    const suggestions = techStackSuggestions([{ techStack: ['REACT'] }, { techStack: ['react'] }, { techStack: ['react'] }]);
    expect(suggestions.filter((name) => name.toLowerCase() === 'react')).toEqual(['react']);
  });

  it('leaves out names with a comma, which the field would split', () => {
    expect(techStackSuggestions([{ techStack: ['A, B'] }])).toEqual([...COMMON_TECHNOLOGIES]);
  });

  it('has only valid, different built-in names', () => {
    expect(new Set(COMMON_TECHNOLOGIES.map((name) => name.toLowerCase())).size).toBe(COMMON_TECHNOLOGIES.length);
    for (const name of COMMON_TECHNOLOGIES) {
      expect(createProjectInputSchema.parse({ name: 'A', techStack: [name] }).techStack).toEqual([name]);
    }
  });
});
