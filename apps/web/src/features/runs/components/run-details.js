import { EXECUTION_LIMITS, isFinalExecutionStatus } from '@devpilot/contracts';
import Head from 'next/head';
import Link from 'next/link';
import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react';

import { describeError, isApiError } from '../../../api/index.js';
import { Button } from '../../../components/button/button.js';
import { ButtonLink } from '../../../components/button/button-link.js';
import { ConfirmationDialog } from '../../../components/dialog/confirmation-dialog.js';
import { ErrorState } from '../../../components/error-state/error-state.js';
import { PageHeader } from '../../../components/page-header/page-header.js';
import { Skeleton } from '../../../components/skeleton/skeleton.js';
import { useToast } from '../../../components/toast/toast-provider.js';
import { profileHref } from '../../agent-profiles/agent-profile-display.js';
import { formatDateTime } from '../../projects/format.js';
import { FAILURE_MESSAGES, formatDuration, formatSeconds, isCancelling, newRunHref, visibleText } from '../run-display.js';
import { cancelRun } from '../runs-api.js';
import { useRun } from '../use-run.js';
import { useWorkerState } from '../use-worker-state.js';

import { RunChanges } from './run-changes.js';
import { RunEvents } from './run-events.js';
import styles from './run-page.module.css';
import { RunResult } from './run-result.js';
import { RunStatus } from './run-status.js';
import { StartWorkerHint } from './worker-notice.js';

/** One run: its state while it works, then the review of what it changed. Use it with `key={runId}`. */
export function RunDetails({ runId }) {
  const { status, run, events, error, pollError, reload, applyRun } = useRun(runId);

  if (status !== 'success') return <RunLoadState status={status} error={error} onRetry={reload} />;

  const final = isFinalExecutionStatus(run.status);
  return (
    <>
      <Head>
        <title>{`${run.agentProfileName} on ${run.projectName} · Runs · DevPilot`}</title>
      </Head>
      <PageHeader
        title={`${run.agentProfileName} on ${run.projectName}`}
        actions={
          final ? (
            <ButtonLink
              href={newRunHref({
                projectId: run.projectId,
                agentProfileId: run.agentProfileId,
                taskId: run.taskId,
                agents: run.agents,
              })}
            >
              New run like this
            </ButtonLink>
          ) : null
        }
      />

      <div className={styles.layout}>
        <div className={styles.main}>
          <RunState run={run} final={final} pollError={pollError} onCancelled={applyRun} />
          <Card id="run-request" title="Request">
            <p className={styles.text}>{run.prompt}</p>
          </Card>
          {run.result ? (
            <Card id="run-result" title="Result">
              <RunResult result={run.result} />
            </Card>
          ) : null}
          {/* A run that never started changed nothing. */}
          {final && run.startedAt !== null ? (
            <Card id="run-changes" title="Changes">
              <RunChanges run={run} onCommitRequested={applyRun} />
            </Card>
          ) : null}
          <Card id="run-events" title="Events">
            {run.agents.length > 0 ? (
              <p className={styles.muted}>
                {run.agentProfileName} runs this work. Each start of another agent is a group with its steps and its report.
              </p>
            ) : null}
            <RunEvents events={events} agents={run.agents} mainAgent={run.agentProfileName} isFinal={final} />
          </Card>
        </div>
        <RunFacts run={run} />
      </div>
    </>
  );
}

function Card({ id, title, children }) {
  return (
    <section className={styles.card} aria-labelledby={id}>
      <h2 id={id} className={styles.cardTitle}>
        {title}
      </h2>
      {children}
    </section>
  );
}

/** The status with what it means, and Cancel while the run is not final. */
function RunState({ run, final, pollError, onCancelled }) {
  const toast = useToast();
  const sectionRef = useRef(null);
  const [confirming, setConfirming] = useState(false);
  const [pending, setPending] = useState(false);
  const [cancelError, setCancelError] = useState(null);
  const cancellable = !final && !isCancelling(run);

  const focusSection = () => sectionRef.current?.focus();

  // The dialog gives the focus back to the Cancel button, but after a
  // successful cancel that button is gone.
  const wasConfirming = useRef(false);
  useEffect(() => {
    if (wasConfirming.current && !confirming && !cancellable && document.activeElement === document.body) focusSection();
    wasConfirming.current = confirming;
  }, [confirming, cancellable]);

  async function confirm() {
    setPending(true);
    setCancelError(null);
    try {
      onCancelled(await cancelRun(run.id));
      setConfirming(false);
    } catch (error) {
      if (isApiError(error, 'EXECUTION_FINISHED')) {
        // The next poll shows how it ended.
        setConfirming(false);
        toast.show({ title: 'The run was not cancelled', description: 'It had already finished.' });
      } else {
        setCancelError(error);
      }
    } finally {
      setPending(false);
    }
  }

  return (
    <section ref={sectionRef} tabIndex={-1} className={styles.card} aria-labelledby="run-state">
      <div className={styles.stateRow}>
        <h2 id="run-state" className={styles.cardTitle}>
          Status
        </h2>
        <div role="status">
          <RunStatus run={run} />
        </div>
        {cancellable ? (
          <CancelButton
            onFocusLost={focusSection}
            onClick={() => {
              setCancelError(null);
              setConfirming(true);
            }}
          />
        ) : null}
      </div>

      <StateText run={run} />
      {pollError ? (
        <p className={styles.warning}>
          The latest state could not be loaded, so this page may be out of date. {describeError(pollError).message} DevPilot
          keeps trying.
        </p>
      ) : null}

      <ConfirmationDialog
        open={confirming}
        title="Cancel this run?"
        description={
          run.agents.length > 0
            ? 'All agents are stopped. The files they have already changed stay as they are in the project folder.'
            : 'The agent is stopped. The files it has already changed stay as they are in the project folder.'
        }
        confirmLabel="Cancel run"
        cancelLabel="Keep running"
        tone="danger"
        pending={pending}
        onConfirm={confirm}
        onCancel={() => setConfirming(false)}
      >
        {cancelError ? <ErrorState title="The run was not cancelled" error={cancelError} headingLevel={3} /> : null}
      </ConfirmationDialog>
    </section>
  );
}

/**
 * Goes away when the run ends. Only if it has the keyboard focus at that
 * moment, `onFocusLost` moves the focus, which would fall to the top of the page.
 */
function CancelButton({ onClick, onFocusLost }) {
  const ref = useRef(null);
  const handleFocusLost = useEffectEvent(onFocusLost);
  useLayoutEffect(() => {
    const button = ref.current;
    // Runs before the button leaves the page.
    return () => {
      if (document.activeElement === button) handleFocusLost();
    };
  }, []);
  return (
    <Button ref={ref} size="sm" className={styles.cancel} onClick={onClick}>
      Cancel run
    </Button>
  );
}

function StateText({ run }) {
  if (run.status === 'failed') {
    const { code, message, retryAt } = run.failure;
    return (
      <div className={styles.failure}>
        <p>{FAILURE_MESSAGES[code]}</p>
        {retryAt ? (
          <p>
            You can start a new run after <time dateTime={retryAt}>{formatDateTime(retryAt)}</time>.
          </p>
        ) : null}
        <p className={styles.failureDetail}>
          Reported by the worker: {visibleText(message)} (<code>{code}</code>)
        </p>
      </div>
    );
  }
  const hasAgents = run.agents.length > 0;
  if (isCancelling(run)) return <p>{hasAgents ? 'The agents are' : 'The agent is'} being stopped. This can take a few seconds.</p>;
  if (run.status === 'queued') return <QueuedText />;
  if (run.status === 'cancelled') {
    if (run.startedAt === null) return <p>The run was cancelled before it started.</p>;
    return <p>The run was cancelled and {hasAgents ? 'the agents were' : 'the agent was'} stopped.</p>;
  }
  if (run.status === 'completed') {
    return (
      <p>
        {hasAgents
          ? 'The agents finished. This does not mean that their changes are correct.'
          : 'The agent finished. This does not mean that its changes are correct.'}
      </p>
    );
  }
  if (hasAgents) {
    return (
      <p>
        {run.agents.some((agent) => agent.canEdit)
          ? 'The agents are working and can change files in the project folder.'
          : 'The agents are reading the project folder. None of them can change files.'}{' '}
        Do not edit the files until the run has finished.
      </p>
    );
  }
  return <p>The agent is changing files in the project folder. Do not edit them until it has finished.</p>;
}

/** Why a queued run waits. Mounted only while it does, so the worker is asked for no longer than that. */
function QueuedText() {
  const { worker } = useWorkerState({ poll: true });
  const expiry = `A run that waits more than ${EXECUTION_LIMITS.QUEUE_HOURS_MAX} hours is not started.`;
  if (worker === 'stopped') {
    return (
      <p className={styles.warning}>
        <strong>The worker is not running</strong>, so this run waits. <StartWorkerHint /> {expiry}
      </p>
    );
  }
  return (
    <p>
      Waiting for the worker. Runs start one at a time, oldest first.{' '}
      {worker === 'unknown' ? (
        <>
          If no other run is in progress and this one stays queued, the worker may not be running. <StartWorkerHint />{' '}
        </>
      ) : null}
      {expiry}
    </p>
  );
}

function RunFacts({ run }) {
  const time = (value) => (value ? <time dateTime={value}>{formatDateTime(value)}</time> : <span className={styles.muted}>—</span>);
  return (
    <aside className={styles.card} aria-labelledby="run-details">
      <h2 id="run-details" className={styles.cardTitle}>
        Details
      </h2>
      <dl className={styles.meta}>
        <dt>Project</dt>
        <dd>
          <Link href={{ pathname: '/projects/[projectId]', query: { projectId: run.projectId } }}>{run.projectName}</Link>
        </dd>
        <dt>Agent profile</dt>
        <dd>
          <Link href={profileHref({ id: run.agentProfileId })}>{run.agentProfileName}</Link>
        </dd>
        {run.agents.length > 0 ? (
          <>
            <dt>Other agents</dt>
            <dd>
              <ul className={styles.agents}>
                {run.agents.map((agent) => (
                  <li key={agent.agentProfileId}>
                    <Link href={profileHref({ id: agent.agentProfileId })}>{agent.agentProfileName}</Link>{' '}
                    <span className={styles.muted}>{agent.canEdit ? 'Can edit' : 'Read only'}</span>
                  </li>
                ))}
              </ul>
            </dd>
          </>
        ) : null}
        <dt>Task</dt>
        <dd>
          {run.taskId ? (
            <Link href={{ pathname: '/tasks', query: { taskId: run.taskId } }}>Open the task</Link>
          ) : (
            <span className={styles.muted}>No task</span>
          )}
        </dd>
        <dt>Tool</dt>
        <dd>Claude Code</dd>
        <dt>Model</dt>
        <dd>{run.model ? visibleText(run.model) : <span className={styles.muted}>Not known</span>}</dd>
        <dt>Time limit</dt>
        <dd>{formatSeconds(run.timeoutSeconds)}</dd>
        <dt>Created</dt>
        <dd>{time(run.createdAt)}</dd>
        <dt>Started</dt>
        <dd>{time(run.startedAt)}</dd>
        <dt>Finished</dt>
        <dd>{time(run.finishedAt)}</dd>
        {run.startedAt && run.finishedAt ? (
          <>
            <dt>Duration</dt>
            <dd>{formatDuration(run.startedAt, run.finishedAt)}</dd>
          </>
        ) : null}
      </dl>
    </aside>
  );
}

/** What the page shows before its run is loaded: a skeleton, or the error. */
export function RunLoadState({ status, error, onRetry }) {
  return (
    <>
      <Head>
        <title>Run · Runs · DevPilot</title>
      </Head>
      <PageHeader title="Run" />
      {status === 'loading' ? (
        <div role="status" aria-busy="true">
          <span className={styles.visuallyHidden}>Loading the run…</span>
          <Skeleton lines={6} />
        </div>
      ) : isApiError(error, 'RESOURCE_NOT_FOUND') ? (
        <div className={styles.notFound}>
          <ErrorState title="Run not found" error={error} />
          <Link href="/runs">Back to Runs</Link>
        </div>
      ) : (
        <ErrorState title="Could not load the run" error={error} onRetry={onRetry} />
      )}
    </>
  );
}
