import { useEffect, useRef, useState } from 'react';

import { ERROR_CODE_MESSAGES, isApiError } from '../../../api/index.js';
import { Button } from '../../../components/button/button.js';
import { Dialog } from '../../../components/dialog/dialog.js';
import { ErrorState } from '../../../components/error-state/error-state.js';
import { Input } from '../../../components/form/input.js';
import { readJiraIssue } from '../tasks-api.js';

import styles from './jira-import.module.css';

/** Errors about what was typed: they belong to the field. */
const FIELD_ERRORS = ['VALIDATION_ERROR', 'INVALID_JIRA_ISSUE', 'JIRA_ISSUE_NOT_FOUND'];

/**
 * Asks for a Jira issue and reads it (contract §8.2, ADR-007).
 * `onImported(jiraImport)` gets the values for the form of a new task;
 * nothing is saved here.
 */
export function JiraImportDialog({ open, onClose, onImported }) {
  // Mounted only while open, so it starts empty every time.
  return open ? <JiraImport onClose={onClose} onImported={onImported} /> : null;
}

function JiraImport({ onClose, onImported }) {
  const inputRef = useRef(null);
  const requestRef = useRef(null);
  const [issue, setIssue] = useState('');
  const [error, setError] = useState(null);
  const [pending, setPending] = useState(false);

  // Closing the dialog gives up the request.
  useEffect(() => () => requestRef.current?.abort(), []);

  const fieldError = isApiError(error, ...FIELD_ERRORS);

  // The field is disabled while the request is pending, so it lost the focus.
  useEffect(() => {
    if (error && !pending) inputRef.current?.focus();
  }, [error, pending]);

  async function handleSubmit(event) {
    event.preventDefault();
    if (pending) return;
    const controller = new AbortController();
    requestRef.current = controller;
    setError(null);
    setPending(true);
    try {
      const jiraImport = await readJiraIssue(issue.trim(), { signal: controller.signal });
      if (!controller.signal.aborted) onImported(jiraImport);
    } catch (failure) {
      if (controller.signal.aborted) return;
      setError(failure);
      setPending(false);
    }
  }

  const missing = isApiError(error, 'JIRA_NOT_CONFIGURED') ? (error.details ?? []).map(({ field }) => field) : [];

  return (
    <Dialog
      open
      onClose={onClose}
      title="Import from Jira"
      description="Fills in the form of a new task. Nothing is saved until you save the task, and nothing changes in Jira."
    >
      <form className={styles.form} onSubmit={handleSubmit} noValidate>
        <Input
          ref={inputRef}
          label="Issue key or link"
          required
          autoComplete="off"
          value={issue}
          disabled={pending}
          error={fieldError ? messageFor(error) : undefined}
          onChange={(event) => {
            setIssue(event.target.value);
            setError(null);
          }}
        />
        {error && !fieldError ? <ErrorState title="The issue was not imported" headingLevel={3} error={error} /> : null}
        {missing.length > 0 ? (
          <div>
            <p>Missing settings:</p>
            <ul className={styles.notes}>
              {missing.map((name) => (
                <li key={name}>
                  <code>{name}</code>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        <div className={styles.actions}>
          <Button type="submit" variant="primary" loading={pending}>
            Import
          </Button>
          <Button onClick={onClose}>Cancel</Button>
        </div>
      </form>
    </Dialog>
  );
}

/** An empty field is a validation error of the API; its message says what to enter. */
const messageFor = (error) => ERROR_CODE_MESSAGES[error.code === 'VALIDATION_ERROR' ? 'INVALID_JIRA_ISSUE' : error.code];
