import Head from 'next/head';

import { PageHeader } from '../../components/page-header/page-header.js';
import { KnowledgeWorkspace } from '../../features/knowledge/components/knowledge-workspace.js';

export default function KnowledgeHubPage() {
  return (
    <>
      <Head>
        <title>Knowledge Hub · DevPilot</title>
      </Head>
      <KnowledgeWorkspace
        pathname="/knowledge"
        header={(newDocumentButton) => (
          <PageHeader
            title="Knowledge Hub"
            description="Markdown documents: global ones for every project, and the documents of each project."
            actions={newDocumentButton}
          />
        )}
      />
    </>
  );
}
