import { EXECUTION_LIMITS } from '@devpilot/contracts';
import { useMemo } from 'react';

import { Badge } from '../../../components/badge/badge.js';
import { ErrorState } from '../../../components/error-state/error-state.js';
import { Skeleton } from '../../../components/skeleton/skeleton.js';
import { useApiResource } from '../../../hooks/use-api-resource.js';
import { diffBlocks } from '../diff-blocks.js';
import { runsLater } from '../files-that-run-later.js';
import { FILE_CHANGE_LABELS, visibleText } from '../run-display.js';
import { getRunDiff } from '../runs-api.js';

import { RunCommit } from './run-commit.js';
import styles from './run-page.module.css';

/**
 * The review of a finished run: the changed files, the ones that run later
 * first and marked, the diff, and below them the commit. Everything from files
 * is plain text.
 */
export function RunChanges({ run, onCommitRequested }) {
  const { changedFiles } = run;
  const diff = useApiResource(run.id, (signal) => getRunDiff(run.id, { signal }));
  const files = changedFiles.map((file) => ({ ...file, reason: runsLater(file.path) }));
  const marked = files.filter((file) => file.reason !== null);
  const sorted = [...marked, ...files.filter((file) => file.reason === null)];

  // The list and the diff are stored together, but either one can be cut.
  if (files.length === 0 && diff.status === 'success' && diff.data.diff === '' && !diff.data.truncated) {
    return <p className={styles.muted}>No files were changed.</p>;
  }

  return (
    <>
      <div className={styles.warning}>
        <p>
          <strong>Read the changes before you run anything in the project.</strong> DevPilot commits them only when
          you ask for it below, and never pushes or reverts. Edits that you made in the folder during the run can appear
          here as the agent’s.
        </p>
        {marked.length > 0 ? (
          <p>
            {marked.length === 1 ? '1 file is' : `${marked.length} files are`} marked <strong>Runs later</strong>: a tool
            or a command can run such a file, or read from it what to run. The marks go by file name, so a file without
            one can run too.
          </p>
        ) : null}
      </div>

      {files.length > 0 ? (
        <ul className={styles.files} aria-label="Changed files" tabIndex={0}>
          {sorted.map((file) => (
            <li key={file.path}>
              <span className={styles.change}>{FILE_CHANGE_LABELS[file.change]}</span>
              <code>{visibleText(file.path)}</code>
              {file.reason ? <Badge tone="warning">Runs later: {file.reason}</Badge> : null}
              {file.ignored ? <Badge>Ignored by Git: not committed</Badge> : null}
            </li>
          ))}
        </ul>
      ) : null}
      {files.length >= EXECUTION_LIMITS.CHANGED_FILES_MAX ? (
        <p className={styles.warning}>
          The list ends at {EXECUTION_LIMITS.CHANGED_FILES_MAX.toLocaleString('en-US')} files. More files may have
          changed, and files that run later may be among them: check with <code>git status</code>.
        </p>
      ) : null}

      <DiffContent diff={diff} />
      {/* Nobody can have read changes that did not load. */}
      {diff.status === 'success' ? (
        <RunCommit run={run} filesThatRunLater={marked} onRequested={onCommitRequested} />
      ) : null}
    </>
  );
}

function DiffContent({ diff }) {
  if (diff.status === 'loading') {
    return (
      <div role="status" aria-busy="true">
        <span className={styles.visuallyHidden}>Loading the diff…</span>
        <Skeleton lines={6} />
      </div>
    );
  }
  if (diff.status === 'error') {
    return <ErrorState title="Could not load the diff" error={diff.error} onRetry={diff.reload} headingLevel={3} />;
  }
  return (
    <>
      {diff.data.truncated ? (
        <p className={styles.warning}>
          The diff was too long and was cut. What is below is not everything: see the rest with <code>git diff</code> in
          the project folder.
        </p>
      ) : null}
      {diff.data.diff === '' ? null : <Diff text={diff.data.diff} />}
    </>
  );
}

function Diff({ text }) {
  const blocks = useMemo(() => diffBlocks(visibleText(text)), [text]);
  return (
    // It scrolls, so the keyboard must reach it.
    <pre className={styles.diff} tabIndex={0} role="region" aria-label="Diff">
      {blocks.map((block, index) => (
        <span key={index} className={styles[block.kind]}>
          {block.text}
          {'\n'}
        </span>
      ))}
    </pre>
  );
}
