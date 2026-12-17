import Head from 'next/head';

import { PageHeader } from '../../components/page-header/page-header.js';
import { CONFIGURATION_NOTICE } from '../../features/agent-profiles/agent-profile-display.js';
import { AgentProfileList } from '../../features/agent-profiles/components/agent-profile-list.js';

export default function AgentProfilesPage() {
  return (
    <>
      <Head>
        <title>Agents · DevPilot</title>
      </Head>
      <AgentProfileList
        header={(newProfileButton) => (
          <PageHeader title="Agents" description={CONFIGURATION_NOTICE} actions={newProfileButton} />
        )}
      />
    </>
  );
}
