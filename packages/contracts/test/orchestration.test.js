import { describe, expect, it } from 'vitest';

import { createExecutionInputSchema } from '../src/index.js';

const ok = (schema, value) => schema.safeParse(value).success;
const paths = (schema, value) => schema.safeParse(value).error?.issues.map((issue) => issue.path.join('.')) ?? [];

const agent = (id, canEdit = false) => ({ agentProfileId: `agent_${id}`, canEdit });
const agents = (count) => Array.from({ length: count }, (_, index) => agent(index));
const input = { agentProfileId: 'agent_main', projectId: 'prj_1', prompt: 'Plan, build and review it.' };

describe('createExecutionInputSchema with agents (ADR-008)', () => {
  const schema = createExecutionInputSchema;

  it('has no agents and the usual time limit unless they are sent', () => {
    expect(schema.parse(input)).toMatchObject({ agents: [], timeoutSeconds: 900 });
    expect(schema.parse({ ...input, agents: [] })).toEqual(schema.parse(input));
  });

  it('keeps the agents and their order, with a longer default time limit', () => {
    const added = [agent('dev', true), agent('review')];
    expect(schema.parse({ ...input, agents: added })).toMatchObject({ agents: added, timeoutSeconds: 1800 });
  });

  it('keeps a time limit that was sent, within the limits of every run', () => {
    expect(schema.parse({ ...input, agents: agents(1), timeoutSeconds: 60 }).timeoutSeconds).toBe(60);
    expect(ok(schema, { ...input, agents: agents(1), timeoutSeconds: 3600 })).toBe(true);
    for (const timeoutSeconds of [59, 3601, null, '900']) expect(ok(schema, { ...input, timeoutSeconds })).toBe(false);
  });

  it('accepts at most 6 agents', () => {
    expect(ok(schema, { ...input, agents: agents(6) })).toBe(true);
    expect(paths(schema, { ...input, agents: agents(7) })).toEqual(['agents']);
  });

  it('rejects a repeated agent and the agent of the run itself', () => {
    expect(paths(schema, { ...input, agents: [agent('a'), agent('a', true)] })).toEqual(['agents.1.agentProfileId']);
    expect(paths(schema, { ...input, agents: [agent('a'), agent('main')] })).toEqual(['agents.1.agentProfileId']);
  });

  it.each([
    ['no canEdit', { agentProfileId: 'agent_a' }],
    ['canEdit as text', { agentProfileId: 'agent_a', canEdit: 'true' }],
    ['an unknown field', { ...agent('a'), model: 'x' }],
    ['no profile', { canEdit: true }],
  ])('rejects an agent with %s', (_, value) => {
    expect(ok(schema, { ...input, agents: [value] })).toBe(false);
  });
});
