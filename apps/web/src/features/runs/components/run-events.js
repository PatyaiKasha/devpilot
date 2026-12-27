import { formatDateTime } from '../../projects/format.js';
import { statusLabel, toolEventText, visibleText } from '../run-display.js';

import styles from './run-page.module.css';

const TIME = new Intl.DateTimeFormat(undefined, { timeStyle: 'medium' });

/** The steps of a run, oldest first. Text from the agent is shown as plain text. */
export function RunEvents({ events }) {
  if (events.length === 0) return <p className={styles.muted}>Nothing has happened yet.</p>;
  return (
    <ol className={styles.events}>
      {events.map((event) => (
        <li key={event.sequence} className={styles.event}>
          <time dateTime={event.createdAt} title={formatDateTime(event.createdAt)} className={styles.eventTime}>
            {TIME.format(new Date(event.createdAt))}
          </time>
          <EventText event={event} />
        </li>
      ))}
    </ol>
  );
}

function EventText({ event }) {
  if (event.type === 'message') return <p className={styles.text}>{visibleText(event.text)}</p>;
  if (event.type === 'status_changed') return <p className={styles.eventStatus}>{statusLabel(event.status)}</p>;
  if (event.type === 'agent_started') return <p className={styles.text}>{visibleText(`Started an agent: ${event.text}`)}</p>;
  if (event.type === 'agent_finished') {
    return <p className={styles.eventStatus}>{event.succeeded ? 'The agent finished' : 'The agent stopped with an error'}</p>;
  }
  const denied = event.type === 'action_denied';
  return (
    <p className={denied ? styles.denied : styles.eventTool}>
      {toolEventText(event)}
      {event.path === null ? (denied ? ' (outside the project, or no single file)' : null) : <> <code>{visibleText(event.path)}</code></>}
    </p>
  );
}
