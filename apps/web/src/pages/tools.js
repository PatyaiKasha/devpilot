import Head from 'next/head';

import { PageHeader } from '../components/page-header/page-header.js';
import { AiToolRegistry } from '../features/ai-tools/components/ai-tool-registry.js';

export default function ToolsPage() {
  return (
    <>
      <Head>
        <title>AI Tools · DevPilot</title>
      </Head>
      <AiToolRegistry
        header={(newToolButton) => (
          <PageHeader
            title="AI Tools"
            description="A registry of the AI tools you work with. DevPilot keeps their details; it does not connect to them."
            actions={newToolButton}
          />
        )}
      />
    </>
  );
}
