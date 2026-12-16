import Head from 'next/head';

import { PageHeader } from '../../../components/page-header/page-header.js';
import { KnowledgeWorkspace } from '../../../features/knowledge/components/knowledge-workspace.js';
import { ProjectLifecycleAction } from '../../../features/projects/components/project-lifecycle-action.js';
import { ProjectLoadState } from '../../../features/projects/components/project-load-state.js';
import { ProjectTabs } from '../../../features/projects/components/project-tabs.js';
import styles from '../../../features/projects/project-pages.module.css';
import { useRouteProject } from '../../../features/projects/use-route-project.js';

const PATHNAME = '/projects/[projectId]/knowledge';

export default function ProjectKnowledgePage() {
  const { projectId, status, data: project, error, reload, setData } = useRouteProject();

  if (status !== 'success') {
    return <ProjectLoadState title="Project knowledge" status={status} error={error} onRetry={reload} />;
  }

  const archived = project.status === 'archived';

  return (
    <>
      <Head>
        <title>{`Knowledge · ${project.name} · DevPilot`}</title>
      </Head>
      <KnowledgeWorkspace
        pathname={PATHNAME}
        projectId={projectId}
        canCreate={!archived}
        header={(newDocumentButton) => (
          <>
            <PageHeader title={project.name} description={project.description} actions={newDocumentButton} />
            <ProjectTabs projectId={projectId} current={PATHNAME} />
            {archived ? (
              <section className={styles.notice} aria-label="Archived project">
                <p>
                  This project is archived. Its documents can still be read and edited; restore the project to add
                  new ones.
                </p>
                <ProjectLifecycleAction project={project} onChange={setData} onStale={reload} size="sm" />
              </section>
            ) : null}
          </>
        )}
      />
    </>
  );
}
