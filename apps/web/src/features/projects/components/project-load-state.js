import Head from 'next/head';
import Link from 'next/link';

import { isApiError } from '../../../api/index.js';
import { ErrorState } from '../../../components/error-state/error-state.js';
import { PageHeader } from '../../../components/page-header/page-header.js';
import { Skeleton } from '../../../components/skeleton/skeleton.js';

import styles from './project-load-state.module.css';

/**
 * What a project page shows before its project is loaded: a skeleton while
 * loading, or the error. A missing project (`404`) gets a way back to the
 * list instead of "Try again".
 */
export function ProjectLoadState({ title, status, error, onRetry }) {
  return (
    <>
      <Head>
        <title>{`${title} · DevPilot`}</title>
      </Head>
      <PageHeader title={title} />
      {status === 'error' ? (
        <ProjectLoadError error={error} onRetry={onRetry} />
      ) : (
        <div className={styles.loading} role="status" aria-busy="true">
          <span className={styles.visuallyHidden}>Loading the project…</span>
          <Skeleton width="40%" />
          <Skeleton lines={3} />
        </div>
      )}
    </>
  );
}

function ProjectLoadError({ error, onRetry }) {
  if (isApiError(error, 'RESOURCE_NOT_FOUND', 'PROJECT_NOT_FOUND')) {
    return (
      <div className={styles.notFound}>
        <ErrorState title="Project not found" error={error} />
        <Link href="/projects">Back to projects</Link>
      </div>
    );
  }
  return <ErrorState title="Could not load the project" error={error} onRetry={onRetry} />;
}
