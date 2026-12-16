import { useRouter } from 'next/router';
import { useState } from 'react';

import { Button } from '../../../components/button/button.js';
import { ButtonLink } from '../../../components/button/button-link.js';
import { EmptyState } from '../../../components/empty-state/empty-state.js';
import { ErrorState } from '../../../components/error-state/error-state.js';
import { Pagination } from '../../../components/pagination/pagination.js';
import { Skeleton } from '../../../components/skeleton/skeleton.js';
import { useApiResource } from '../../../hooks/use-api-resource.js';
import { useProjectChoices } from '../../projects/use-project-choices.js';
import { listKnowledgeDocuments } from '../knowledge-api.js';
import { clearFilters, DEFAULT_LIST_PARAMS, hasFilters, parseListParams, toRouterQuery } from '../knowledge-list-query.js';

import { KnowledgeArchiveDialog } from './knowledge-archive-dialog.js';
import { KnowledgeListToolbar } from './knowledge-list-toolbar.js';
import { KnowledgeTable } from './knowledge-table.js';
import styles from './knowledge-workspace.module.css';

/** Where "New document" goes: the editor, with the project preselected on a project's tab. */
export function newDocumentHref(projectId) {
  return { pathname: '/knowledge/new', query: projectId ? { projectId } : {} };
}

/**
 * A Knowledge list with its toolbar and archiving (contract §8.7), shared
 * by the Knowledge Hub and a project's Knowledge tab. Documents open on
 * their own page (`/knowledge/[documentId]`), where they are read and edited.
 *
 * - `pathname`: the page pattern the list state is kept in (its URL query).
 * - `projectId`: set on a project's tab: the list shows that project's
 *   documents only and a new document starts in it; leave it out for every
 *   document (global and project ones).
 * - `canCreate`: false hides "New document" (an archived project).
 * - `header(newDocumentButton)` renders the page header with the button.
 */
export function KnowledgeWorkspace({ pathname, projectId, canCreate = true, header }) {
  const router = useRouter();
  const scope = projectId === undefined ? {} : { projectId };
  const params = parseListParams(router.query, scope);
  // Wait for the router: before hydration a static page has no query.
  const key = router.isReady ? JSON.stringify(params) : null;
  const list = useApiResource(key, (signal) => listKnowledgeDocuments(params, { signal }));
  const inHub = projectId === undefined;
  const projects = useProjectChoices({ enabled: inHub });
  const [archiving, setArchiving] = useState(null);

  /** Shows the list with `next` parameters. */
  function navigate(next, { replace = false } = {}) {
    const go = replace ? router.replace : router.push;
    go({ pathname, query: toRouterQuery(next, scope) }, undefined, { shallow: true, scroll: false });
  }

  /** Any change but the page starts at page 1. */
  function updateParams(changes, options) {
    navigate({ ...params, page: DEFAULT_LIST_PARAMS.page, ...changes }, options);
  }

  const filtered = hasFilters(params, scope);
  const newDocumentButton = canCreate ? (
    <ButtonLink variant="primary" href={newDocumentHref(projectId)}>
      New document
    </ButtonLink>
  ) : null;

  return (
    <>
      {header(newDocumentButton)}
      <KnowledgeListToolbar
        params={params}
        projects={inHub ? projects.projects : null}
        filtered={filtered}
        // Typing a search replaces the history entry instead of adding one per pause.
        onChange={(changes) => updateParams(changes, { replace: 'q' in changes })}
        onClear={() => navigate(clearFilters(params, scope))}
      />
      <KnowledgeListContent
        list={list}
        filtered={filtered}
        inProject={!inHub}
        canCreate={canCreate}
        newHref={newDocumentHref(projectId)}
        onClearFilters={() => navigate(clearFilters(params, scope))}
        onPageChange={(page) => navigate({ ...params, page })}
      >
        {(documents) => (
          <KnowledgeTable
            documents={documents}
            projectsById={inHub ? projects.byId : null}
            onArchive={setArchiving}
          />
        )}
      </KnowledgeListContent>
      <KnowledgeArchiveDialog
        document={archiving}
        onClose={() => setArchiving(null)}
        onArchived={() => {
          setArchiving(null);
          list.reload();
        }}
      />
    </>
  );
}

function KnowledgeListContent({ list, filtered, inProject, canCreate, newHref, onClearFilters, onPageChange, children }) {
  if (list.status === 'loading') {
    return (
      <div className={styles.loading} role="status" aria-busy="true">
        <span className={styles.visuallyHidden}>Loading documents…</span>
        {Array.from({ length: 5 }, (_, index) => (
          <Skeleton key={index} variant="block" height="48px" />
        ))}
      </div>
    );
  }

  if (list.status === 'error') {
    return <ErrorState title="Could not load documents" error={list.error} onRetry={list.reload} />;
  }

  const { data: documents, meta } = list.data;

  if (documents.length > 0) {
    return (
      <>
        {children(documents)}
        <Pagination
          label="Documents pages"
          page={meta.page}
          totalPages={meta.totalPages}
          totalItems={meta.totalItems}
          onPageChange={onPageChange}
        />
      </>
    );
  }

  // A page past the end, e.g. after the last document of that page was archived.
  if (meta.totalItems > 0) {
    return (
      <EmptyState
        title="This page is empty"
        description="There are fewer documents than when this page was opened."
        action={<Button onClick={() => onPageChange(DEFAULT_LIST_PARAMS.page)}>Go to the first page</Button>}
      />
    );
  }

  if (filtered) {
    return (
      <EmptyState
        title="No documents match these filters"
        description="Change or clear the search and filters to see more documents."
        action={<Button onClick={onClearFilters}>Clear filters</Button>}
      />
    );
  }

  const action = canCreate ? (
    <ButtonLink variant="primary" href={newHref}>
      Write a document
    </ButtonLink>
  ) : null;

  if (inProject) {
    return (
      <EmptyState
        title="No documents in this project"
        description={
          canCreate
            ? 'Keep this project’s requirements, specifications and decisions here, written in Markdown.'
            : 'This project is archived. Restore it to add documents.'
        }
        action={action}
      />
    );
  }

  return (
    <EmptyState
      title="No documents yet"
      description="Write global documents, such as coding rules for every project, or documents for one project."
      action={action}
    />
  );
}
