// Orchestrated runs (contract §21, ADR-008): accepted, not implemented yet. No
// endpoint uses these schemas. They become part of execution.schema.js in the
// change that implements them in the API.
import { z } from 'zod';

import { idSchema } from '../common/id.schema.js';

import { createExecutionInputSchema, EXECUTION_LIMITS, executionEventSchema } from './execution.schema.js';

export const ORCHESTRATION_LIMITS = Object.freeze({
  AGENTS_MAX: 6,
  AGENT_CALLS_MAX: 10,
  /** Of a run with added agents; without them it stays `EXECUTION_LIMITS.TIMEOUT_SECONDS_DEFAULT`. */
  TIMEOUT_SECONDS_DEFAULT: 1800,
});

/** Added to `EXECUTION_FAILURE_CODES`: more than `AGENT_CALLS_MAX` starts of agents. */
export const ORCHESTRATION_FAILURE_CODES = Object.freeze(['agent_limit_reached']);

function checkUnique(agents, context) {
  const seen = new Set();
  for (const [index, { agentProfileId }] of agents.entries()) {
    if (seen.has(agentProfileId)) {
      context.addIssue({ code: 'custom', path: [index, 'agentProfileId'], message: 'Each agent can be added once' });
    }
    seen.add(agentProfileId);
  }
}

/** The agents the main agent of a run may start, as sent by a client. */
export const executionAgentsInputSchema = z
  .array(z.strictObject({ agentProfileId: idSchema, canEdit: z.boolean() }))
  .max(ORCHESTRATION_LIMITS.AGENTS_MAX)
  .superRefine(checkUnique);

/** `agents` of the Execution DTO, in the order of the request. The names are copies made at creation. */
export const executionAgentsSchema = z
  .array(z.strictObject({ agentProfileId: idSchema, agentProfileName: z.string().min(1), canEdit: z.boolean() }))
  .max(ORCHESTRATION_LIMITS.AGENTS_MAX)
  .superRefine(checkUnique);

/** `POST /executions` body with `agents`. The service checks every reference. */
export const createOrchestratedExecutionInputSchema = createExecutionInputSchema
  .extend({
    agents: executionAgentsInputSchema.default([]),
    timeoutSeconds: createExecutionInputSchema.shape.timeoutSeconds.unwrap().optional(),
  })
  .superRefine(({ agentProfileId, agents }, context) => {
    const index = agents.findIndex((agent) => agent.agentProfileId === agentProfileId);
    if (index !== -1) {
      context.addIssue({ code: 'custom', path: ['agents', index, 'agentProfileId'], message: 'The agent of the run cannot start itself' });
    }
  })
  .transform((input) => ({
    ...input,
    timeoutSeconds:
      input.timeoutSeconds ??
      (input.agents.length > 0 ? ORCHESTRATION_LIMITS.TIMEOUT_SECONDS_DEFAULT : EXECUTION_LIMITS.TIMEOUT_SECONDS_DEFAULT),
  }));

/** The number of a start within the run. One profile can be started twice, also at the same time. */
const agentCallSchema = z.number().int().min(1).max(ORCHESTRATION_LIMITS.AGENT_CALLS_MAX);

const [statusChanged, message, toolUsed, actionDenied] = executionEventSchema.options;
const agentEventShape = (type, shape) =>
  z.strictObject({ ...statusChanged.omit({ status: true }).shape, type: z.literal(type), agentCall: agentCallSchema, ...shape });

/** The events of §7.8 with the agent they belong to: `agentCall` is null for the main agent. */
export const orchestratedExecutionEventSchema = z.discriminatedUnion('type', [
  statusChanged,
  ...[message, toolUsed, actionDenied].map((event) => event.extend({ agentCall: agentCallSchema.nullable() })),
  agentEventShape('agent_started', { agentProfileId: idSchema, text: z.string().min(1).max(EXECUTION_LIMITS.EVENT_TEXT_MAX) }),
  agentEventShape('agent_finished', { succeeded: z.boolean() }),
]);
