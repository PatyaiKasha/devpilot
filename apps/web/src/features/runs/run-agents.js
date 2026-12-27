// The agents that the owner adds to a run (ADR-008), in the shape of the
// contract's input: `[{ agentProfileId, canEdit }]`.
import { EXECUTION_LIMITS } from '@devpilot/contracts';

const MODES = Object.freeze({ edit: true, read: false });

/** The `agents` value of a link to the form: `<id>:edit,<id>:read`. */
export function agentsParam(agents) {
  return agents.map(({ agentProfileId, canEdit }) => `${agentProfileId}:${canEdit ? 'edit' : 'read'}`).join(',');
}

/**
 * The agents of a link to the form: `{ agents, leftOut }`. Only `profiles`
 * (the enabled ones) can be added, once each, without the agent of the run.
 * `leftOut` is true when the link named anything else.
 */
export function parseAgentsParam(value, { profiles, agentProfileId }) {
  if (value === undefined || value === '') return { agents: [], leftOut: false };
  // A repeated parameter is an array, and no link of DevPilot has one.
  const parts = typeof value === 'string' ? value.split(',') : [];
  const agents = [];
  for (const part of parts) {
    // An ID is opaque: only the last colon belongs to the link.
    const colon = part.lastIndexOf(':');
    const id = part.slice(0, Math.max(colon, 0));
    const mode = part.slice(colon + 1);
    const canBeAdded =
      Object.hasOwn(MODES, mode) &&
      id !== agentProfileId &&
      profiles.some((profile) => profile.id === id) &&
      !agents.some((agent) => agent.agentProfileId === id) &&
      agents.length < EXECUTION_LIMITS.AGENTS_MAX;
    if (canBeAdded) agents.push({ agentProfileId: id, canEdit: MODES[mode] });
  }
  return { agents, leftOut: parts.length === 0 || agents.length < parts.length };
}

/** Whether both hold the same agents with the same rights, in any order. */
export function sameAgents(first, second) {
  return (
    first.length === second.length &&
    first.every((agent) =>
      second.some((other) => other.agentProfileId === agent.agentProfileId && other.canEdit === agent.canEdit),
    )
  );
}
