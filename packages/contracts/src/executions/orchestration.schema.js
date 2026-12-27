// Creating an orchestrated run (contract §21, ADR-008): accepted, not open yet.
// `POST /executions` uses `createExecutionInputSchema` and refuses `agents`
// until the worker can start them; this schema replaces it then.
import { z } from 'zod';

import { idSchema } from '../common/id.schema.js';

import { checkUniqueAgents, createExecutionInputSchema, EXECUTION_LIMITS, timeoutSecondsInputSchema } from './execution.schema.js';

/** Of a run with added agents; without them it is `EXECUTION_LIMITS.TIMEOUT_SECONDS_DEFAULT`. */
export const ORCHESTRATED_TIMEOUT_SECONDS_DEFAULT = 1800;

/** The agents the main agent of a run may start, as sent by a client. */
export const executionAgentsInputSchema = z
  .array(z.strictObject({ agentProfileId: idSchema, canEdit: z.boolean() }))
  .max(EXECUTION_LIMITS.AGENTS_MAX)
  .superRefine(checkUniqueAgents);

/** `POST /executions` body with `agents`. The service checks every reference. */
export const createOrchestratedExecutionInputSchema = createExecutionInputSchema
  .extend({ agents: executionAgentsInputSchema.default([]), timeoutSeconds: timeoutSecondsInputSchema.optional() })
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
      (input.agents.length > 0 ? ORCHESTRATED_TIMEOUT_SECONDS_DEFAULT : EXECUTION_LIMITS.TIMEOUT_SECONDS_DEFAULT),
  }));
