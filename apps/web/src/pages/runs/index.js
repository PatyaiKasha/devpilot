import Head from 'next/head';

import { ButtonLink } from '../../components/button/button-link.js';
import { PageHeader } from '../../components/page-header/page-header.js';
import { RunList } from '../../features/runs/components/run-list.js';
import { newRunHref } from '../../features/runs/run-display.js';

export default function RunsPage() {
  return (
    <>
      <Head>
        <title>Runs · DevPilot</title>
      </Head>
      <PageHeader
        title="Runs"
        description="Agents working in the local folders of your projects. They change files; you review and commit."
        actions={
          <ButtonLink variant="primary" href={newRunHref()}>
            New run
          </ButtonLink>
        }
      />
      <RunList />
    </>
  );
}
