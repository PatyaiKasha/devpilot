import Head from 'next/head';
import { useRouter } from 'next/router';

import { Button } from '../../components/button/button.js';
import { ButtonLink } from '../../components/button/button-link.js';
import { EmptyState } from '../../components/empty-state/empty-state.js';
import { ErrorState } from '../../components/error-state/error-state.js';
import { PageHeader } from '../../components/page-header/page-header.js';
import { Pagination } from '../../components/pagination/pagination.js';
import { Skeleton } from '../../components/skeleton/skeleton.js';
import { ProjectListToolbar } from '../../features/projects/components/project-list-toolbar.js';
import { ProjectTable } from '../../features/projects/components/project-table.js';
import {
  DEFAULT_LIST_PARAMS,
  parseListParams,
  toRouterQuery,
} from '../../features/projects/project-list-query.js';
import styles from '../../features/projects/project-list.module.css';
import { listProjects } from '../../features/projects/projects-api.js';
import { useApiResource } from '../../hooks/use-api-resource.js';

const NEW_PROJECT_HREF = '/projects/new';

export default function ProjectsPage() {
  const router = useRouter();
  const params = parseListParams(router.query);
  // Wait for the router: before hydration a static page has no query.
  const key = router.isReady ? JSON.stringify(params) : null;
  const list = useApiResource(key, (signal) => listProjects(params, { signal }));

  /** Shows the list with `changes` applied; any change but the page starts at page 1. */
  function updateParams(changes, { replace = false } = {}) {
    const next = { ...params, page: DEFAULT_LIST_PARAMS.page, ...changes };
    const navigate = replace ? router.replace : router.push;
    navigate({ pathname: '/projects', query: toRouterQuery(next) }, undefined, { shallow: true, scroll: false });
  }

  return (
    <>
      <Head>
        <title>Projects · DevPilot</title>
      </Head>
      <PageHeader
        title="Projects"
        description="Everything you are building."
        actions={
          <ButtonLink variant="primary" href={NEW_PROJECT_HREF}>
            New project
          </ButtonLink>
        }
      />
      <ProjectListToolbar
        params={params}
        // Typing a search replaces the history entry instead of adding one per pause.
        onChange={(changes) => updateParams(changes, { replace: 'q' in changes })}
      />
      <ProjectListContent list={list} params={params} onParamsChange={updateParams} />
    </>
  );
}

function ProjectListContent({ list, params, onParamsChange }) {
  if (list.status === 'loading') {
    return (
      <div className={styles.loading} role="status" aria-busy="true">
        <span className={styles.visuallyHidden}>Loading projects…</span>
        {Array.from({ length: 5 }, (_, index) => (
          <Skeleton key={index} variant="block" height="48px" />
        ))}
      </div>
    );
  }

  if (list.status === 'error') {
    return <ErrorState title="Could not load projects" error={list.error} onRetry={list.reload} />;
  }

  const { data: projects, meta } = list.data;

  if (projects.length === 0) {
    return <EmptyProjectList params={params} totalItems={meta.totalItems} onParamsChange={onParamsChange} />;
  }

  return (
    <>
      <ProjectTable projects={projects} />
      <Pagination
        label="Projects pages"
        page={meta.page}
        totalPages={meta.totalPages}
        totalItems={meta.totalItems}
        onPageChange={(page) => onParamsChange({ page })}
      />
    </>
  );
}

function EmptyProjectList({ params, totalItems, onParamsChange }) {
  // A page past the end, e.g. after the last project of that page was archived.
  if (totalItems > 0) {
    return (
      <EmptyState
        title="This page is empty"
        description="There are fewer projects than when this page was opened."
        action={<Button onClick={() => onParamsChange({})}>Go to the first page</Button>}
      />
    );
  }

  if (params.q !== undefined) {
    return (
      <EmptyState
        title="No projects match your search"
        description={`Nothing found for “${params.q}”. Try another word, or search in all projects.`}
        action={
          <Button onClick={() => onParamsChange({ q: undefined, status: DEFAULT_LIST_PARAMS.status })}>
            Clear filters
          </Button>
        }
      />
    );
  }

  if (params.status === 'archived') {
    return (
      <EmptyState
        title="No archived projects"
        description="Projects you archive are kept here, out of the default list."
        action={<Button onClick={() => onParamsChange({ status: DEFAULT_LIST_PARAMS.status })}>Show active projects</Button>}
      />
    );
  }

  // No active projects (archived ones may exist), or none at all.
  return (
    <EmptyState
      title="No projects yet"
      description={
        params.status === 'all'
          ? 'Create a project to keep its description, tech stack, repository and instructions in one place.'
          : 'Create a project to keep its description, tech stack, repository and instructions in one place. Archived projects are under the Archived filter.'
      }
      action={
        <ButtonLink variant="primary" href={NEW_PROJECT_HREF}>
          Create project
        </ButtonLink>
      }
    />
  );
}
