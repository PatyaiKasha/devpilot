import Head from 'next/head';

import { PageHeader } from '../components/page-header/page-header.js';
import { AiModelCatalog } from '../features/ai-models/components/ai-model-catalog.js';

export default function ModelsPage() {
  return (
    <>
      <Head>
        <title>AI Models · DevPilot</title>
      </Head>
      <AiModelCatalog
        header={(actions) => (
          <PageHeader
            title="AI Models"
            description="A catalog of AI providers and models with the details you keep. DevPilot does not connect to them."
            actions={actions}
          />
        )}
      />
    </>
  );
}
