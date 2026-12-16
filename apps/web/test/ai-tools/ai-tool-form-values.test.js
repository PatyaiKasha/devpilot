import { AI_TOOL_CATEGORIES } from '@devpilot/contracts';
import { describe, expect, it } from 'vitest';

import { AI_TOOL_CATEGORY_OPTIONS, displayUrl, enabledDisplay } from '../../src/features/ai-tools/ai-tool-display.js';
import {
  aiToolToFormValues,
  changedFields,
  emptyAiToolFormValues,
  fieldErrorsFrom,
  validateAiToolForm,
} from '../../src/features/ai-tools/ai-tool-form-values.js';

const TOOL = {
  id: '00000000-0000-4000-8000-000000000001',
  name: 'Cursor',
  description: null,
  websiteUrl: 'https://cursor.com',
  category: 'ide',
  notes: null,
  isEnabled: true,
  createdAt: '2026-12-13T10:00:00.000Z',
  updatedAt: '2026-12-13T10:00:00.000Z',
};

describe('AI tool form values', () => {
  it('starts empty, without a category, and enabled', () => {
    expect(emptyAiToolFormValues()).toEqual({
      name: '',
      category: '',
      websiteUrl: '',
      description: '',
      notes: '',
      isEnabled: true,
    });
  });

  it('asks for a name and a category', () => {
    expect(validateAiToolForm(emptyAiToolFormValues())).toEqual({
      errors: { name: 'Enter a tool name.', category: 'Choose a category.' },
    });
  });

  it('normalizes a valid form into the create payload', () => {
    const values = { ...emptyAiToolFormValues(), name: '  Claude Code ', category: 'terminal', isEnabled: false };
    expect(validateAiToolForm(values)).toEqual({
      input: {
        name: 'Claude Code',
        category: 'terminal',
        websiteUrl: null,
        description: null,
        notes: null,
        isEnabled: false,
      },
    });
  });

  it('rejects a website that is not HTTP(S) and text over the limits', () => {
    const values = {
      ...emptyAiToolFormValues(),
      name: 'x'.repeat(101),
      category: 'ide',
      websiteUrl: 'ftp://example.com',
      notes: 'n'.repeat(5001),
    };
    expect(validateAiToolForm(values).errors).toEqual({
      name: 'Use at most 100 characters.',
      websiteUrl: 'Enter a full web address starting with http:// or https://, or leave it empty.',
      notes: 'Use at most 5,000 characters.',
    });
  });

  it('round-trips a tool and sends only the changed fields', () => {
    const values = aiToolToFormValues(TOOL);
    expect(values).toMatchObject({ description: '', notes: '', websiteUrl: 'https://cursor.com' });
    const { input } = validateAiToolForm({ ...values, notes: 'Daily driver', isEnabled: false });
    expect(changedFields(TOOL, input)).toEqual({ notes: 'Daily driver', isEnabled: false });
    expect(changedFields(TOOL, validateAiToolForm(values).input)).toEqual({});
  });

  it('maps API validation details to fields', () => {
    expect(
      fieldErrorsFrom([
        { field: 'websiteUrl', code: 'invalid_format' },
        { field: 'unknown', code: 'custom' },
        { code: 'custom' },
      ]),
    ).toEqual({ websiteUrl: 'Enter a full web address starting with http:// or https://, or leave it empty.' });
  });
});

describe('AI tool display', () => {
  it('labels every contract category', () => {
    expect(AI_TOOL_CATEGORY_OPTIONS.map((option) => option.value)).toEqual(AI_TOOL_CATEGORIES);
    expect(AI_TOOL_CATEGORY_OPTIONS.every((option) => option.label && option.label !== option.value)).toBe(true);
  });

  it('describes the registry state without claiming a connection', () => {
    expect(enabledDisplay(true).label).toBe('Enabled');
    expect(enabledDisplay(false).label).toBe('Disabled');
    for (const state of [true, false]) {
      expect(enabledDisplay(state).label).not.toMatch(/connect|online|live|available/i);
    }
  });

  it('shortens a website for display', () => {
    expect(displayUrl('https://cursor.com/')).toBe('cursor.com');
    expect(displayUrl('http://example.com/docs')).toBe('example.com/docs');
  });
});
