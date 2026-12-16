import Head from 'next/head';

import { PageHeader } from '../../../components/page-header/page-header.js';
import { ProjectLifecycleAction } from '../../../features/projects/components/project-lifecycle-action.js';
import { ProjectLoadState } from '../../../features/projects/components/project-load-state.js';
import { ProjectTabs } from '../../../features/projects/components/project-tabs.js';
import styles from '../../../features/projects/project-pages.module.css';
import { useRouteProject } from '../../../features/projects/use-route-project.js';
import { TaskWorkspace } from '../../../features/tasks/components/task-workspace.js';

const PATHNAME = '/projects/[projectId]/tasks';

export default function ProjectTasksPage() {
  const { projectId, status, data: project, error, reload, setData } = useRouteProject();

  if (status !== 'success') {
    return <ProjectLoadState title="Project tasks" status={status} error={error} onRetry={reload} />;
  }

  const archived = project.status === 'archived';

  return (
    <>
      <Head>
        <title>{`Tasks · ${project.name} · DevPilot`}</title>
      </Head>
      <TaskWorkspace
        pathname={PATHNAME}
        projectId={projectId}
        canCreate={!archived}
        header={(newTaskButton) => (
          <>
            <PageHeader title={project.name} description={project.description} actions={newTaskButton} />
            <ProjectTabs projectId={projectId} current={PATHNAME} />
            {archived ? (
              <section className={styles.notice} aria-label="Archived project">
                <p>This project is archived. Its tasks can still be updated; restore the project to add new ones.</p>
                <ProjectLifecycleAction project={project} onChange={setData} onStale={reload} size="sm" />
              </section>
            ) : null}
          </>
        )}
      />
    </>
  );
}
