import Head from 'next/head';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { useState } from 'react';

import { isApiError } from '../../api/index.js';
import { Badge } from '../../components/badge/badge.js';
import { Button } from '../../components/button/button.js';
import { ErrorState } from '../../components/error-state/error-state.js';
import { PageHeader } from '../../components/page-header/page-header.js';
import { Skeleton } from '../../components/skeleton/skeleton.js';
import { useToast } from '../../components/toast/toast-provider.js';
import { KnowledgeArchiveDialog } from '../../features/knowledge/components/knowledge-archive-dialog.js';
import { KnowledgeForm } from '../../features/knowledge/components/knowledge-form.js';
import styles from '../../features/knowledge/components/knowledge-document.module.css';
import { MarkdownView } from '../../features/knowledge/components/markdown-view.js';
import { getKnowledgeDocument, updateKnowledgeDocument } from '../../features/knowledge/knowledge-api.js';
import { categoryLabel, documentListHref, scopeLabel } from '../../features/knowledge/knowledge-display.js';
import { changedFields, documentToFormValues } from '../../features/knowledge/knowledge-form-values.js';
import { formatDateTime } from '../../features/projects/format.js';
import { useProjectChoices } from '../../features/projects/use-project-choices.js';
import { useApiResource } from '../../hooks/use-api-resource.js';
import { useEditFocus } from '../../hooks/use-edit-focus.js';
import { useConfirmLeave } from '../../unsaved-changes/unsaved-changes-provider.js';

/** A knowledge document: read it (rendered Markdown), edit it, archive it. */
export default function KnowledgeDocumentPage() {
  const router = useRouter();
  const toast = useToast();
  const confirmLeave = useConfirmLeave();
  const { documentId } = router.query;
  const id = router.isReady && typeof documentId === 'string' && documentId !== '' ? documentId : null;
  const { status, data: document, error, reload, setData } = useApiResource(id, (signal) =>
    getKnowledgeDocument(id, { signal }),
  );
  const projects = useProjectChoices();
  const [editing, setEditing] = useState(false);
  const { formContainerRef, editButtonRef } = useEditFocus(editing);
  const [archiving, setArchiving] = useState(false);

  if (status !== 'success') {
    return <DocumentLoadState status={status} error={error} onRetry={reload} />;
  }

  const archived = document.archivedAt !== null;
  const project = projects.byId.get(document.projectId);

  async function save(input) {
    const changes = changedFields(document, input);
    // Only the spelling changed (e.g. spaces around a comma): nothing to save.
    if (Object.keys(changes).length === 0) {
      setEditing(false);
      return;
    }
    try {
      const updated = await updateKnowledgeDocument(document.id, changes);
      setData(updated);
      setEditing(false);
      toast.show({ title: 'Document saved', description: updated.title, tone: 'success' });
    } catch (caught) {
      // Archived elsewhere since this page loaded (G-07): show the current state.
      if (isApiError(caught, 'ALREADY_ARCHIVED')) {
        setEditing(false);
        reload();
      }
      throw caught;
    }
  }

  return (
    <>
      <Head>
        <title>{`${document.title} · Knowledge · DevPilot`}</title>
      </Head>
      <PageHeader
        title={editing ? 'Edit document' : document.title}
        description={editing ? document.title : undefined}
        actions={
          archived || editing ? null : (
            <>
              <Button ref={editButtonRef} onClick={() => setEditing(true)}>
                Edit
              </Button>
              <Button variant="danger" onClick={() => setArchiving(true)}>
                Archive
              </Button>
            </>
          )
        }
      />

      {archived ? (
        <section className={styles.notice} aria-label="Archived document">
          <p>This document was archived on {formatDateTime(document.archivedAt)}. It is read-only.</p>
        </section>
      ) : null}

      {editing ? (
        <div ref={formContainerRef}>
          <KnowledgeForm
            initialValues={documentToFormValues(document)}
            projects={projects.projects}
            submitLabel="Save changes"
            requireChanges
            onSubmit={save}
            onCancel={() => confirmLeave(() => setEditing(false))}
          />
        </div>
      ) : (
        <div className={styles.layout}>
          <article className={styles.content} aria-label="Document content">
            <MarkdownView content={document.content} />
          </article>
          <aside className={styles.details} aria-labelledby="document-details">
            <h2 id="document-details" className={styles.detailsTitle}>
              Details
            </h2>
            <dl className={styles.meta}>
              <dt>Scope</dt>
              <dd>
                {document.projectId !== null && project ? (
                  <Link href={documentListHref(document)}>{scopeLabel(document, project)}</Link>
                ) : (
                  scopeLabel(document, project)
                )}
              </dd>
              <dt>Category</dt>
              <dd>
                <Badge>{categoryLabel(document.category)}</Badge>
              </dd>
              <dt>Tags</dt>
              <dd>
                {document.tags.length > 0 ? (
                  <ul className={styles.tags}>
                    {document.tags.map((tag) => (
                      <li key={tag}>
                        <Badge>{tag}</Badge>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <span className={styles.muted}>None</span>
                )}
              </dd>
              <dt>Created</dt>
              <dd>
                <time dateTime={document.createdAt}>{formatDateTime(document.createdAt)}</time>
              </dd>
              <dt>Updated</dt>
              <dd>
                <time dateTime={document.updatedAt}>{formatDateTime(document.updatedAt)}</time>
              </dd>
            </dl>
          </aside>
        </div>
      )}

      <KnowledgeArchiveDialog
        document={archiving ? document : null}
        onClose={() => setArchiving(false)}
        onArchived={() => {
          setArchiving(false);
          router.push(documentListHref(document));
        }}
      />
    </>
  );
}

function DocumentLoadState({ status, error, onRetry }) {
  return (
    <>
      <Head>
        <title>Document · Knowledge · DevPilot</title>
      </Head>
      <PageHeader title="Document" />
      {status === 'loading' ? (
        <div className={styles.loading} role="status" aria-busy="true">
          <span className={styles.visuallyHidden}>Loading the document…</span>
          <Skeleton width="40%" />
          <Skeleton lines={6} />
        </div>
      ) : isApiError(error, 'RESOURCE_NOT_FOUND') ? (
        <div className={styles.notFound}>
          <ErrorState title="Document not found" error={error} />
          <Link href="/knowledge">Back to the Knowledge Hub</Link>
        </div>
      ) : (
        <ErrorState title="Could not load the document" error={error} onRetry={onRetry} />
      )}
    </>
  );
}
