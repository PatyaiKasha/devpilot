import styles from './run-page.module.css';

/** How to get the worker back. `pnpm local:start` refuses to start beside a running DevPilot. */
export function StartWorkerHint() {
  return (
    <>
      To start it, stop DevPilot with Ctrl+C in its terminal and run <code>pnpm local:start</code> again.
    </>
  );
}

/** The warning above the list and the form, for `worker` of `useWorkerState`. Nothing unless it is known to be stopped. */
export function WorkerNotice({ worker }) {
  // The live region is always there, so that a warning that comes later is announced.
  return (
    <div role="status">
      {worker === 'stopped' ? (
        <p className={styles.workerNotice}>
          <strong>The worker is not running.</strong> New runs wait in the queue until it starts. <StartWorkerHint />
        </p>
      ) : null}
    </div>
  );
}
