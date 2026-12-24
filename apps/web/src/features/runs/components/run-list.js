import { useRouter } from 'next/router';

import { Button } from '../../../components/button/button.js';
import { ButtonLink } from '../../../components/button/button-link.js';
import { EmptyState } from '../../../components/empty-state/empty-state.js';
import { ErrorState } from '../../../components/error-state/error-state.js';
import { Pagination } from '../../../components/pagination/pagination.js';
import { Skeleton } from '../../../components/skeleton/skeleton.js';
import { useApiResource } from '../../../hooks/use-api-resource.js';
import { newRunHref } from '../run-display.js';
import { clearFilters, DEFAULT_LIST_PARAMS, hasFilters, parseListParams, toRouterQuery } from '../run-list-query.js';
import { listRuns } from '../runs-api.js';
import { useWorkerState } from '../use-worker-state.js';

import styles from './run-list.module.css';
import { RunListToolbar } from './run-list-toolbar.js';
import { RunTable } from './run-table.js';
import { WorkerNotice } from './worker-notice.js';

/** The list of runs with its filters, sort and pages (contract §8.10), kept in the page URL. */
export function RunList() {
  const router = useRouter();
  const params = parseListParams(router.query);
  // Wait for the router: before hydration a static page has no query.
  const list = useApiResource(router.isReady ? JSON.stringify(params) : null, (signal) => listRuns(params, { signal }));
  const { worker, reload: reloadWorker } = useWorkerState();

  function navigate(next) {
    router.push({ pathname: '/runs', query: toRouterQuery(next) }, undefined, { shallow: true, scroll: false });
  }

  return (
    <>
      <WorkerNotice worker={worker} />
      <RunListToolbar
        params={params}
        filtered={hasFilters(params)}
        // Any change but the page starts at page 1.
        onChange={(changes) => navigate({ ...params, page: DEFAULT_LIST_PARAMS.page, ...changes })}
        onClear={() => navigate(clearFilters(params))}
        onRefresh={() => {
          list.reload();
          reloadWorker();
        }}
      />
      <RunListContent
        list={list}
        filtered={hasFilters(params)}
        onClearFilters={() => navigate(clearFilters(params))}
        onPageChange={(page) => navigate({ ...params, page })}
      />
    </>
  );
}

function RunListContent({ list, filtered, onClearFilters, onPageChange }) {
  if (list.status === 'loading') {
    return (
      <div className={styles.loading} role="status" aria-busy="true">
        <span className={styles.visuallyHidden}>Loading runs…</span>
        {Array.from({ length: 5 }, (_, index) => (
          <Skeleton key={index} variant="block" height="48px" />
        ))}
      </div>
    );
  }

  if (list.status === 'error') {
    return <ErrorState title="Could not load runs" error={list.error} onRetry={list.reload} />;
  }

  const { data: runs, meta } = list.data;
  if (runs.length > 0) {
    return (
      <>
        <RunTable runs={runs} />
        <Pagination
          label="Runs pages"
          page={meta.page}
          totalPages={meta.totalPages}
          totalItems={meta.totalItems}
          onPageChange={onPageChange}
        />
      </>
    );
  }

  // A page past the end, e.g. after a shared link to a later page.
  if (meta.totalItems > 0) {
    return (
      <EmptyState
        title="This page is empty"
        description="There are fewer runs than when this page was opened."
        action={<Button onClick={() => onPageChange(DEFAULT_LIST_PARAMS.page)}>Go to the first page</Button>}
      />
    );
  }

  if (filtered) {
    return (
      <EmptyState
        title="No runs match these filters"
        description="Change or clear the filters to see more runs."
        action={<Button onClick={onClearFilters}>Clear filters</Button>}
      />
    );
  }

  return (
    <EmptyState
      title="No runs yet"
      description="Start an agent profile on a project, follow what it does, and review the files it changed."
      action={
        <ButtonLink variant="primary" href={newRunHref()}>
          Start your first run
        </ButtonLink>
      }
    />
  );
}
