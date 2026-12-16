import Head from 'next/head';
import { useRouter } from 'next/router';

import { PageHeader } from '../../components/page-header/page-header.js';
import { Skeleton } from '../../components/skeleton/skeleton.js';
import { useToast } from '../../components/toast/toast-provider.js';
import { KnowledgeForm } from '../../features/knowledge/components/knowledge-form.js';
import { createKnowledgeDocument } from '../../features/knowledge/knowledge-api.js';
import { documentHref, documentListHref } from '../../features/knowledge/knowledge-display.js';
import { emptyKnowledgeFormValues } from '../../features/knowledge/knowledge-form-values.js';
import { useProjectChoices } from '../../features/projects/use-project-choices.js';

/**
 * The editor of a new document. `?projectId=…` (from a project's Knowledge
 * tab) preselects that project; without it the document starts global.
 */
export default function NewKnowledgeDocumentPage() {
  const router = useRouter();
  const toast = useToast();
  const projects = useProjectChoices();
  const projectId = typeof router.query.projectId === 'string' && router.query.projectId !== '' ? router.query.projectId : null;

  async function create(input) {
    const document = await createKnowledgeDocument(input);
    toast.show({ title: 'Document created', description: document.title, tone: 'success' });
    await router.push(documentHref(document));
  }

  // The project to preselect must be among the choices before the form starts.
  const ready = router.isReady && projects.status !== 'loading';

  return (
    <>
      <Head>
        <title>New document · DevPilot</title>
      </Head>
      <PageHeader
        title="New document"
        description="Write it in Markdown. A global document is shared by every project; a project document belongs to one."
      />
      {ready ? (
        <KnowledgeForm
          initialValues={emptyKnowledgeFormValues({ projectId })}
          projects={projects.projects}
          submitLabel="Create document"
          onSubmit={create}
          onCancel={() => router.push(documentListHref({ projectId }))}
        />
      ) : (
        <div role="status" aria-busy="true">
          <Skeleton lines={4} />
        </div>
      )}
    </>
  );
}
