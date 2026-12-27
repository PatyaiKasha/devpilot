import { useId } from 'react';

import { formatDateTime } from '../../projects/format.js';
import { callStateLabel, groupEvents } from '../event-groups.js';
import { statusLabel, toolEventText, visibleText } from '../run-display.js';

import styles from './run-page.module.css';

const TIME = new Intl.DateTimeFormat(undefined, { timeStyle: 'medium' });

/**
 * The steps of a run, oldest first, with those of an added agent in a group
 * of their own. Text from the agents is shown as plain text.
 * `agents`: the added ones of the run; `mainAgent`: the name of the one that
 * starts them, shown only when there are any; `isFinal`: the run is over.
 */
export function RunEvents({ events, agents, mainAgent, isFinal }) {
  if (events.length === 0) return <p className={styles.muted}>Nothing has happened yet.</p>;
  const names = new Map(agents.map((agent) => [agent.agentProfileId, agent.agentProfileName]));
  return (
    <ol className={styles.events}>
      {groupEvents(events).map((item) =>
        item.kind === 'step' ? (
          <Step key={item.event.sequence} event={item.event} actor={agents.length > 0 ? mainAgent : undefined} />
        ) : (
          <CallGroup
            key={`call-${item.call}`}
            group={item}
            name={names.get(item.start?.agentProfileId) ?? 'Another agent'}
            mainAgent={mainAgent}
            isFinal={isFinal}
          />
        ),
      )}
    </ol>
  );
}

function EventTime({ event }) {
  return (
    <time dateTime={event.createdAt} title={formatDateTime(event.createdAt)} className={styles.eventTime}>
      {TIME.format(new Date(event.createdAt))}
    </time>
  );
}

/** `actor`: the name of the agent, where nothing around the step tells it. */
function Step({ event, actor }) {
  return (
    <li className={styles.event}>
      <EventTime event={event} />
      <EventText event={event} actor={actor} />
    </li>
  );
}

/**
 * One start of an added agent. It starts open; `open` never changes, so React
 * leaves alone what the owner closed when new steps arrive.
 */
function CallGroup({ group, name, mainAgent, isFinal }) {
  const titleId = useId();
  const { call, start, steps, report, end } = group;
  const first = start ?? steps[0] ?? report ?? end;
  return (
    <li className={styles.event}>
      <EventTime event={first} />
      <details open className={styles.call} aria-labelledby={titleId}>
        <summary>
          <span id={titleId} className={styles.callTitle}>
            {call}. {visibleText(mainAgent)} → {visibleText(name)}
          </span>{' '}
          <span className={end && !end.succeeded ? styles.denied : styles.muted}>{callStateLabel(group, isFinal)}</span>
        </summary>
        <div className={styles.callBody}>
          {start ? <TitledText title={`Asked by ${visibleText(mainAgent)}`} text={start.text} /> : null}
          {steps.length > 0 ? (
            <ol className={styles.events}>
              {steps.map((event) => (
                <Step key={event.sequence} event={event} />
              ))}
            </ol>
          ) : null}
          {report ? <TitledText title="Report" text={report.text} /> : null}
        </div>
      </details>
    </li>
  );
}

function TitledText({ title, text }) {
  return (
    <div>
      <p className={styles.callLabel}>{title}</p>
      <p className={styles.text}>{visibleText(text)}</p>
    </div>
  );
}

function EventText({ event, actor }) {
  if (event.type === 'message') {
    return actor ? <TitledText title={visibleText(actor)} text={event.text} /> : <p className={styles.text}>{visibleText(event.text)}</p>;
  }
  if (event.type === 'status_changed') return <p className={styles.eventStatus}>{statusLabel(event.status)}</p>;
  const denied = event.type === 'action_denied';
  return (
    <p className={denied ? styles.denied : styles.eventTool}>
      {actor ? <span className={styles.actor}>{visibleText(actor)}: </span> : null}
      {toolEventText(event)}
      {event.path === null ? (denied ? ' (outside the project, or no single file)' : null) : <> <code>{visibleText(event.path)}</code></>}
    </p>
  );
}
