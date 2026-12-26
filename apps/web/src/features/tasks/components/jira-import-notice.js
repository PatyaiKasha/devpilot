import { searchResultUrl, STRING_ARRAY_LIMITS, TASK_LIMITS } from '@devpilot/contracts';
import Link from 'next/link';

import styles from './jira-import.module.css';

const number = (value) => value.toLocaleString('en-US');

/** What the import changed or left out, by the code of the note (contract §7.11). */
const NOTE_TEXTS = {
  title_cut: () => `The title was longer than ${number(TASK_LIMITS.TITLE_MAX)} characters and was cut.`,
  description_cut: () => `The description was longer than ${number(TASK_LIMITS.DESCRIPTION_MAX)} characters and was cut.`,
  description_incomplete: (details) => `Not taken from the description: ${details.join(', ')}.`,
  priority_unknown: ([name]) => `DevPilot does not know the priority “${name}”, so it is set to Medium.`,
  labels_left_out: (details) =>
    `Labels left out: ${details.join(', ')}. A task has up to ${STRING_ARRAY_LIMITS.MAX_ITEMS} labels of at most ${STRING_ARRAY_LIMITS.MAX_ITEM_LENGTH} characters, without commas.`,
};

/** A link to the Jira issue of a task, named by its key. */
export function JiraLink({ url }) {
  return (
    <a href={url} target="_blank" rel="noreferrer">
      {url.slice(url.lastIndexOf('/') + 1)}
    </a>
  );
}

/** Above the form of a task that is being imported: where it came from and what to check. */
export function JiraImportNotice({ jiraImport: { task, notes, existingTask } }) {
  return (
    <section className={styles.notice} aria-label="Import from Jira">
      <p>
        Filled in from <JiraLink url={task.jiraUrl} />. Read the text before you save it: other people wrote it, and an agent
        gets it when you use the task in a run.
      </p>
      {existingTask ? (
        <p className={styles.warning}>
          <strong>Already imported:</strong> <Link href={searchResultUrl('tasks', existingTask.id)}>{existingTask.title}</Link>
        </p>
      ) : null}
      {notes.length > 0 ? (
        <ul className={styles.notes}>
          {notes.map(({ code, details }) => (
            <li key={code}>{NOTE_TEXTS[code](details)}</li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
