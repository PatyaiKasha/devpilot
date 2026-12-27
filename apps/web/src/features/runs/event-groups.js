/**
 * The flat events of a run (contract §7.8) as what the main agent did, with
 * one group for each start of another agent, placed where it was started:
 *
 * - `{ kind: 'step', event }`: a step of the main agent, or a change of the status;
 * - `{ kind: 'call', call, start, steps, report, end }`: `start` and `end` are
 *   the `agent_started` and `agent_finished` events, or null while there is
 *   none; `report` is the message the agent ended with, `steps` the others.
 *
 * The steps of two calls can be mixed, so the number of the call decides, not
 * the order. The same events always give the same groups, with new steps at
 * the end: a list drawn from them keeps its state from poll to poll.
 */
export function groupEvents(events) {
  const items = [];
  const calls = new Map();

  function groupOf(call) {
    if (!calls.has(call)) {
      const group = { kind: 'call', call, start: null, steps: [], report: null, end: null };
      calls.set(call, group);
      items.push(group);
    }
    return calls.get(call);
  }

  for (const event of events) {
    if (event.type === 'status_changed' || event.agentCall === null) {
      items.push({ kind: 'step', event });
      continue;
    }
    const group = groupOf(event.agentCall);
    if (event.type === 'agent_started') {
      group.start = event;
    } else if (event.type === 'agent_finished') {
      group.end = event;
      // An agent that failed has no report: its last message is an ordinary step.
      if (event.succeeded && group.steps.at(-1)?.type === 'message') group.report = group.steps.pop();
    } else {
      group.steps.push(event);
    }
  }
  return items;
}

/** The state of a group in words. `isFinal`: the run is over. */
export function callStateLabel({ end }, isFinal) {
  if (end) return end.succeeded ? 'Finished' : 'Stopped with an error';
  return isFinal ? 'Ended with the run' : 'Working';
}
