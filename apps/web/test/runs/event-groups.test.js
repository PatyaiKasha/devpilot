import { describe, expect, it } from 'vitest';

import { callStateLabel, groupEvents } from '../../src/features/runs/event-groups.js';

/** Events from short forms, numbered with gaps as the API may send them. */
const eventsOf = (...list) => list.map((event, index) => ({ sequence: index * 2 + 1, createdAt: '2026-12-27T10:00:00.000Z', ...event }));
const start = (agentCall, agentProfileId) => ({ type: 'agent_started', agentCall, agentProfileId, text: `Do ${agentCall}.` });
const say = (agentCall, text) => ({ type: 'message', agentCall, text });
const end = (agentCall, succeeded = true) => ({ type: 'agent_finished', agentCall, succeeded });
const status = (value) => ({ type: 'status_changed', status: value });

/** The groups as short texts: what is where. */
const outline = (events) =>
  groupEvents(events).map((item) =>
    item.kind === 'step'
      ? (item.event.text ?? item.event.status)
      : { call: item.call, profile: item.start?.agentProfileId, steps: item.steps.map(({ text }) => text), report: item.report?.text ?? null },
  );

describe('groupEvents', () => {
  it('keeps mixed calls apart, each one where it started, also of one profile twice', () => {
    const events = eventsOf(
      status('running'), say(null, 'Plan'), start(1, 'a'), start(2, 'a'), say(2, 'two'), say(1, 'one'),
      say(null, 'Meanwhile'), say(2, 'Report 2'), end(2), say(1, 'Report 1'), end(1), say(null, 'Done'), status('completed'),
    );
    expect(outline(events)).toEqual([
      'running',
      'Plan',
      { call: 1, profile: 'a', steps: ['one'], report: 'Report 1' },
      { call: 2, profile: 'a', steps: ['two'], report: 'Report 2' },
      'Meanwhile',
      'Done',
      'completed',
    ]);
  });

  it('has a report only after a successful end', () => {
    expect(outline(eventsOf(start(1, 'a'), say(1, 'one')))).toEqual([{ call: 1, profile: 'a', steps: ['one'], report: null }]);
    expect(outline(eventsOf(start(1, 'a'), say(1, 'one'), end(1, false)))).toEqual([{ call: 1, profile: 'a', steps: ['one'], report: null }]);
  });

  it('loses no step of a call whose start is not there', () => {
    expect(outline(eventsOf(say(3, 'three')))).toEqual([{ call: 3, profile: undefined, steps: ['three'], report: null }]);
  });

  it('leaves the events of a run with one agent as they are', () => {
    const events = eventsOf(status('running'), say(null, 'Plan'), status('completed'));
    expect(groupEvents(events)).toEqual(events.map((event) => ({ kind: 'step', event })));
  });
});

describe('callStateLabel', () => {
  it.each([
    [{ end: null }, false, 'Working'],
    [{ end: null }, true, 'Ended with the run'],
    [{ end: { succeeded: true } }, false, 'Finished'],
    [{ end: { succeeded: false } }, true, 'Stopped with an error'],
  ])('%j, run over: %s → %s', (group, isFinal, label) => {
    expect(callStateLabel(group, isFinal)).toBe(label);
  });
});
