import { EXECUTION_LIMITS } from '@devpilot/contracts';
import { useEffect, useRef, useState } from 'react';

import { isApiError } from '../../../api/index.js';
import { Button } from '../../../components/button/button.js';
import { ConfirmationDialog } from '../../../components/dialog/confirmation-dialog.js';
import { ErrorState } from '../../../components/error-state/error-state.js';
import { Textarea } from '../../../components/form/textarea.js';
import { useToast } from '../../../components/toast/toast-provider.js';
import { useApiResource } from '../../../hooks/use-api-resource.js';
import { getTask } from '../../tasks/tasks-api.js';
import { COMMIT_FAILURE_MESSAGES, defaultCommitMessage, statusLabel, visibleText } from '../run-display.js';
import { commitRun, getRun } from '../runs-api.js';
import { useWorkerState } from '../use-worker-state.js';

import styles from './run-page.module.css';
import { StartWorkerHint } from './worker-notice.js';

const SHORT_HASH = 7;

/** The commit of the changes above it: the button, or how the request went. */
export function RunCommit({ run, filesThatRunLater, onRequested }) {
  const { commit } = run;
  const sectionRef = useRef(null);
  const [confirming, setConfirming] = useState(false);
  const canCommit = commit.state === 'available' || commit.state === 'failed';

  // The dialog gives the focus back to the button, but after a request the button is gone.
  const wasConfirming = useRef(false);
  useEffect(() => {
    if (wasConfirming.current && !confirming && !canCommit && document.activeElement === document.body) {
      sectionRef.current?.focus();
    }
    wasConfirming.current = confirming;
  }, [confirming, canCommit]);

  return (
    <section ref={sectionRef} tabIndex={-1} className={styles.commit} aria-labelledby="run-commit">
      <h3 id="run-commit" className={styles.cardTitle}>
        Commit
      </h3>
      <div role="status">
        <CommitState commit={commit} />
      </div>
      {canCommit ? (
        <div>
          <Button variant="primary" onClick={() => setConfirming(true)}>
            Commit changes
          </Button>
        </div>
      ) : null}
      {canCommit || confirming ? (
        <CommitDialog
          open={confirming}
          run={run}
          filesThatRunLater={filesThatRunLater.filter((file) => !file.ignored)}
          onClose={() => setConfirming(false)}
          onRequested={onRequested}
        />
      ) : null}
    </section>
  );
}

function CommitState({ commit }) {
  switch (commit.state) {
    case 'unavailable':
      return (
        <p>
          DevPilot cannot commit these changes. Commit or discard them yourself: <code>git status</code> and{' '}
          <code>git diff</code> in the project folder show all of them.
        </p>
      );
    case 'requested':
      return <RequestedText />;
    case 'committed':
      return (
        <p>
          Committed as <code title={commit.hash}>{commit.hash.slice(0, SHORT_HASH)}</code>. The commit is only on this
          computer: DevPilot never pushes.
        </p>
      );
    case 'failed':
      return (
        <div className={styles.failure}>
          <p>Nothing was committed. {COMMIT_FAILURE_MESSAGES[commit.failure.code]}</p>
          <p className={styles.failureDetail}>
            Reported by the worker: {visibleText(commit.failure.message)} (<code>{commit.failure.code}</code>)
          </p>
        </div>
      );
    default:
      return <p>One commit of all changes above, on this computer only.</p>;
  }
}

/** Why a requested commit waits. Mounted only while it does, so the worker is asked for no longer than that. */
function RequestedText() {
  const { worker } = useWorkerState({ poll: true });
  const expiry = `A request that waits more than ${EXECUTION_LIMITS.QUEUE_HOURS_MAX} hours is dropped.`;
  if (worker === 'stopped') {
    return (
      <p className={styles.warning}>
        <strong>The worker is not running</strong>, so the commit waits. <StartWorkerHint /> {expiry}
      </p>
    );
  }
  return (
    <p>
      Waiting for the worker to make the commit. It does this between runs.{' '}
      {worker === 'unknown' ? (
        <>
          If no run is in progress and this does not change, the worker may not be running. <StartWorkerHint />{' '}
        </>
      ) : null}
      {expiry}
    </p>
  );
}

/** Where the message in the field comes from, while that is not the owner. */
function suggestionText(suggestion, edited) {
  if (suggestion.state === 'writing') {
    return 'Claude Code is writing a message from the changes. You do not have to wait for it.';
  }
  return suggestion.state === 'ready' && edited === null
    ? 'Claude Code wrote this message from the changes. Check it before you commit.'
    : null;
}

function CommitDialog({ open, run, filesThatRunLater, onClose, onRequested }) {
  const toast = useToast();
  // Without the task, for example when it cannot be loaded, the request gives the message.
  const task = useApiResource(run.taskId, (signal) => getTask(run.taskId, { signal }));
  const [edited, setEdited] = useState(run.commit.message);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(null);
  const [isEmpty, setIsEmpty] = useState(false);
  const { suggestion } = run.commit;
  // A suggestion that arrives late takes the place of the default only: `edited` is what the owner typed.
  const message = edited ?? suggestion.message ?? defaultCommitMessage(run, task.data);

  const committed = run.changedFiles.filter((file) => !file.ignored).length;
  const ignored = run.changedFiles.length - committed;

  function close() {
    setError(null);
    setIsEmpty(false);
    onClose();
  }

  async function confirm() {
    if (message.trim() === '') {
      setIsEmpty(true);
      return;
    }
    setPending(true);
    setError(null);
    try {
      onRequested(await commitRun(run.id, { message }));
      close();
    } catch (failure) {
      if (isApiError(failure, 'EXECUTION_ALREADY_COMMITTED')) {
        // Asked for in another tab: show how that went.
        await getRun(run.id).then(onRequested, () => {});
        toast.show({ title: 'No second commit was requested', description: 'The commit of this run was already made or requested.' });
        close();
      } else {
        setError(failure);
      }
    } finally {
      setPending(false);
    }
  }

  return (
    <ConfirmationDialog
      open={open}
      title="Commit these changes?"
      description={`${committed === 1 ? '1 file' : `${committed} files`} in one commit, with your name from the settings of Git. Nothing is pushed.`}
      confirmLabel="Commit"
      pending={pending}
      onConfirm={confirm}
      onCancel={close}
    >
      <div className={styles.commitForm}>
        {run.status === 'completed' ? null : (
          <p className={styles.warning}>
            The status of this run is <strong>{statusLabel(run.status)}</strong>: the agent may not have finished its changes.
          </p>
        )}
        {filesThatRunLater.length > 0 ? (
          <div className={styles.warning}>
            <p>
              Marked <strong>Runs later</strong>:
            </p>
            <ul className={styles.commitFiles} aria-label="Files that run later" tabIndex={0}>
              {filesThatRunLater.map((file) => (
                <li key={file.path}>
                  <code>{visibleText(file.path)}</code>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        {ignored > 0 ? (
          <p>{ignored === 1 ? '1 file that Git ignores is' : `${ignored} files that Git ignores are`} not part of the commit.</p>
        ) : null}
        <Textarea
          label="Commit message"
          required
          rows={4}
          maxLength={EXECUTION_LIMITS.COMMIT_MESSAGE_MAX}
          value={message}
          error={isEmpty ? 'Write a commit message.' : undefined}
          disabled={pending}
          onChange={(event) => {
            setEdited(event.target.value);
            setIsEmpty(false);
          }}
        />
        <p role="status" className={styles.muted}>
          {suggestionText(suggestion, edited)}
        </p>
        {error ? <ErrorState title="The commit was not requested" error={error} headingLevel={3} /> : null}
      </div>
    </ConfirmationDialog>
  );
}
