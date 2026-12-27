import { describe, expect, it } from 'vitest';

import {
  createExecutionInputSchema,
  createOrchestratedExecutionInputSchema,
  EXECUTION_EVENT_TYPES,
  EXECUTION_FAILURE_CODES,
  executionAgentsSchema,
  executionEventSchema,
  ORCHESTRATION_FAILURE_CODES,
  ORCHESTRATION_LIMITS,
  orchestratedExecutionEventSchema,
} from '../src/index.js';

const ok = (schema, value) => schema.safeParse(value).success;
const paths = (schema, value) => schema.safeParse(value).error?.issues.map((issue) => issue.path.join('.')) ?? [];

const agent = (id, canEdit = false) => ({ agentProfileId: `agent_${id}`, canEdit });
const agents = (count) => Array.from({ length: count }, (_, index) => agent(index));
const input = { agentProfileId: 'agent_main', projectId: 'prj_1', prompt: 'Plan, build and review it.' };

describe('createOrchestratedExecutionInputSchema', () => {
  const schema = createOrchestratedExecutionInputSchema;

  it('gives the same result as today when no agents are added', () => {
    expect(schema.parse(input)).toEqual({ ...createExecutionInputSchema.parse(input), agents: [] });
    expect(schema.parse(input).timeoutSeconds).toBe(900);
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

  it('is not part of the endpoint yet', () => {
    expect(ok(createExecutionInputSchema, { ...input, agents: [] })).toBe(false);
  });
});

describe('executionAgentsSchema', () => {
  const stored = { ...agent('a'), agentProfileName: 'Reviewer' };

  it('needs a name, no repeats and nothing else', () => {
    expect(ok(executionAgentsSchema, [])).toBe(true);
    expect(ok(executionAgentsSchema, [stored])).toBe(true);
    expect(ok(executionAgentsSchema, [agent('a')])).toBe(false);
    expect(ok(executionAgentsSchema, [stored, stored])).toBe(false);
    expect(ok(executionAgentsSchema, [{ ...stored, instructions: 'secret' }])).toBe(false);
    expect(ok(executionAgentsSchema, agents(7).map((item) => ({ ...item, agentProfileName: 'A' })))).toBe(false);
  });
});

describe('orchestratedExecutionEventSchema', () => {
  const base = { sequence: 1, createdAt: '2026-12-27T10:00:00.000Z' };
  const steps = [
    { ...base, type: 'message', text: 'Done.' },
    { ...base, type: 'tool_used', tool: 'edit', path: 'src/a.js', succeeded: true },
    { ...base, type: 'action_denied', tool: 'read', path: '.env' },
  ];
  const started = { ...base, type: 'agent_started', agentCall: 1, agentProfileId: 'agent_a', text: 'Fix the bug.' };
  const finished = { ...base, type: 'agent_finished', agentCall: 1, succeeded: true };

  it('has the events of a run and two new ones', () => {
    expect(orchestratedExecutionEventSchema.options.map((option) => option.shape.type.value)).toEqual([
      ...EXECUTION_EVENT_TYPES,
      'agent_started',
      'agent_finished',
    ]);
  });

  it.each(steps)('$type says which start of an agent it belongs to, or null', (event) => {
    for (const agentCall of [null, 1, ORCHESTRATION_LIMITS.AGENT_CALLS_MAX]) {
      expect(ok(orchestratedExecutionEventSchema, { ...event, agentCall })).toBe(true);
    }
    for (const agentCall of [undefined, 0, 11, 1.5, '1']) {
      expect(ok(orchestratedExecutionEventSchema, { ...event, agentCall })).toBe(false);
    }
    expect(ok(executionEventSchema, event)).toBe(true);
  });

  it('a change of status belongs to the run, not to an agent', () => {
    const event = { ...base, type: 'status_changed', status: 'running' };
    expect(ok(orchestratedExecutionEventSchema, event)).toBe(true);
    expect(ok(orchestratedExecutionEventSchema, { ...event, agentCall: null })).toBe(false);
  });

  it('agent_started and agent_finished have exactly their fields', () => {
    for (const event of [started, finished]) {
      expect(ok(orchestratedExecutionEventSchema, event)).toBe(true);
      expect(ok(orchestratedExecutionEventSchema, { ...event, agentCall: null })).toBe(false);
      expect(ok(orchestratedExecutionEventSchema, { ...event, extra: 1 })).toBe(false);
      for (const field of Object.keys(event)) {
        expect(ok(orchestratedExecutionEventSchema, { ...event, [field]: undefined }), field).toBe(false);
      }
    }
    expect(ok(orchestratedExecutionEventSchema, { ...started, text: '' })).toBe(false);
    expect(ok(orchestratedExecutionEventSchema, { ...started, text: 'x'.repeat(20_001) })).toBe(false);
  });
});

it('the new failure code is not one of the codes in use', () => {
  expect(ORCHESTRATION_FAILURE_CODES).toEqual(['agent_limit_reached']);
  expect(EXECUTION_FAILURE_CODES).not.toContain('agent_limit_reached');
});
