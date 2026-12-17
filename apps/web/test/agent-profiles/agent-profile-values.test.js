import { AGENT_PROFILE_LIMITS } from '@devpilot/contracts';
import { describe, expect, it } from 'vitest';

import { enabledDisplay, newProfileHref, referenceItems } from '../../src/features/agent-profiles/agent-profile-display.js';
import {
  changedFields,
  emptyAgentProfileFormValues,
  fieldErrorsFrom,
  formValuesChanged,
  invalidReferenceIds,
  profileToFormValues,
  templateToFormValues,
  validateAgentProfileForm,
} from '../../src/features/agent-profiles/agent-profile-form-values.js';
import {
  clearFilters,
  DEFAULT_LIST_PARAMS,
  hasFilters,
  parseListParams,
  toRouterQuery,
} from '../../src/features/agent-profiles/agent-profile-list-query.js';

import { makeProfile } from './fake-agent-profiles-api.js';

const filled = (overrides = {}) => ({
  ...emptyAgentProfileFormValues(),
  name: 'Reviewer',
  role: 'reviewer',
  instructions: 'Review it.',
  ...overrides,
});

describe('Agent profile form values', () => {
  it('turns form values into the create payload', () => {
    const { input } = validateAgentProfileForm(
      filled({
        name: '  Reviewer ',
        description: '',
        capabilities: ' code_review, , testing ',
        preferredToolId: 'tool-1',
        projectIds: ['p2', 'p1'],
        isEnabled: false,
      }),
    );
    expect(input).toEqual({
      name: 'Reviewer',
      role: 'reviewer',
      description: null,
      instructions: 'Review it.',
      preferredToolId: 'tool-1',
      preferredModelId: null,
      capabilities: ['code_review', 'testing'],
      projectIds: ['p2', 'p1'],
      knowledgeDocumentIds: [],
      isEnabled: false,
    });
  });

  it('reports each invalid field with the form’s own message', () => {
    const { errors } = validateAgentProfileForm(
      filled({
        name: ' ',
        role: '',
        instructions: 'x'.repeat(AGENT_PROFILE_LIMITS.INSTRUCTIONS_MAX + 1),
        capabilities: 'a, a',
      }),
    );
    expect(errors).toEqual({
      name: 'Enter a profile name.',
      role: 'Enter a role, for example: reviewer.',
      instructions: 'Use at most 20,000 characters.',
      capabilities: expect.stringMatching(/^List up to 20 different capabilities/),
    });
  });

  it('maps INVALID_REFERENCE details to fields and to the refused IDs', () => {
    const details = [
      { field: 'preferredModelId', code: 'not_found' },
      { field: 'projectIds.1', code: 'archived' },
      { field: 'knowledgeDocumentIds.0', code: 'not_found' },
      { field: 'knowledgeDocumentIds.2', code: 'archived' },
    ];
    expect(fieldErrorsFrom(details)).toEqual({
      preferredModelId: 'This model no longer exists. Choose another one, or none.',
      projectIds: 'A selected project is archived. Clear it, or restore the project first.',
      knowledgeDocumentIds: 'A selected document no longer exists. Clear it and try again.',
    });
    expect(
      invalidReferenceIds(details, { projectIds: ['p1', 'p2'], knowledgeDocumentIds: ['d1', 'd2', 'd3'] }),
    ).toEqual({ projectIds: ['p2'], knowledgeDocumentIds: ['d1', 'd3'] });
  });

  it('round-trips a profile and sends only what changed', () => {
    const profile = makeProfile({
      description: 'Checks changes.',
      capabilities: ['code_review'],
      projectIds: ['p1', 'p2'],
      preferredToolId: 'tool-1',
    });
    const values = profileToFormValues(profile);
    expect(values).toMatchObject({ description: 'Checks changes.', capabilities: 'code_review', preferredModelId: '' });
    expect(formValuesChanged(values, { ...values })).toBe(false);

    // Ticking the same projects in another order is no change: arrays are sets.
    const reordered = { ...values, projectIds: ['p2', 'p1'] };
    expect(formValuesChanged(values, reordered)).toBe(false);
    expect(changedFields(profile, validateAgentProfileForm(reordered).input)).toEqual({});

    const edited = { ...values, projectIds: ['p2'], preferredToolId: '', capabilities: 'code_review, testing' };
    expect(formValuesChanged(values, edited)).toBe(true);
    expect(changedFields(profile, validateAgentProfileForm(edited).input)).toEqual({
      projectIds: ['p2'],
      preferredToolId: null,
      capabilities: ['code_review', 'testing'],
    });
  });

  it('starts a template copy without a name, enabled, and without references that cannot be added', () => {
    const template = makeProfile({
      name: 'Code Reviewer',
      isEnabled: false,
      preferredToolId: 'gone-tool',
      preferredModelId: 'model-1',
      projectIds: ['active', 'archived'],
      knowledgeDocumentIds: ['doc-1', 'archived-doc'],
    });
    const values = templateToFormValues(template, {
      toolIds: new Set(['tool-1']),
      modelIds: new Set(['model-1']),
      projectIds: new Set(['active']),
      knowledgeDocumentIds: new Set(['doc-1']),
    });
    expect(values).toMatchObject({
      name: '',
      role: template.role,
      instructions: template.instructions,
      isEnabled: true,
      preferredToolId: '',
      preferredModelId: 'model-1',
      projectIds: ['active'],
      knowledgeDocumentIds: ['doc-1'],
    });
  });
});

describe('Agent profile display', () => {
  it('never shows the selectable state as a run state', () => {
    expect(enabledDisplay(true)).toEqual({ label: 'Enabled', tone: 'success' });
    expect(enabledDisplay(false)).toEqual({ label: 'Disabled', tone: 'neutral' });
  });

  it('keeps unknown references listed with a neutral label', () => {
    const byId = new Map([['p1', { id: 'p1', name: 'Alpha' }]]);
    const items = referenceItems(['p1', 'p9'], byId, (project) => ({ label: project.name, href: '/x' }), 'Unavailable');
    expect(items).toEqual([
      { id: 'p1', label: 'Alpha', href: '/x', missing: false },
      { id: 'p9', label: 'Unavailable', href: null, missing: true },
    ]);
  });

  it('links a template copy through the from parameter', () => {
    expect(newProfileHref()).toEqual({ pathname: '/agents/new', query: {} });
    expect(newProfileHref({ id: 'a1' })).toEqual({ pathname: '/agents/new', query: { from: 'a1' } });
  });
});

describe('Agent profile list query', () => {
  it('reads filters from the URL and ignores invalid values', () => {
    expect(parseListParams({ q: ' review ', role: ' reviewer ', isEnabled: 'false', sortBy: 'name', sortOrder: 'asc' })).toEqual({
      ...DEFAULT_LIST_PARAMS,
      q: 'review',
      role: 'reviewer',
      isEnabled: false,
      sortBy: 'name',
      sortOrder: 'asc',
    });
    expect(parseListParams({ isEnabled: 'yes', sortBy: 'role', page: '0', role: 'x'.repeat(81) })).toEqual(
      DEFAULT_LIST_PARAMS,
    );
  });

  it('writes only what differs from the defaults', () => {
    expect(toRouterQuery(DEFAULT_LIST_PARAMS)).toEqual({});
    expect(toRouterQuery({ ...DEFAULT_LIST_PARAMS, role: 'qa', isEnabled: true, page: 2 })).toEqual({
      role: 'qa',
      isEnabled: 'true',
      page: '2',
    });
  });

  it('clears every filter but keeps the sort', () => {
    const params = { ...DEFAULT_LIST_PARAMS, q: 'a', role: 'qa', isEnabled: false, sortBy: 'name', page: 3 };
    expect(hasFilters(params)).toBe(true);
    const cleared = clearFilters(params);
    expect(hasFilters(cleared)).toBe(false);
    expect(cleared).toMatchObject({ sortBy: 'name', page: 1 });
  });
});
