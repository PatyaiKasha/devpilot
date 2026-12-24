import { parseGitHubRepositoryUrl } from '@devpilot/contracts';
import Head from 'next/head';

import { Badge } from '../../../components/badge/badge.js';
import { ButtonLink } from '../../../components/button/button-link.js';
import { PageHeader } from '../../../components/page-header/page-header.js';
import { ProjectGitHub } from '../../../features/projects/components/project-github.js';
import { ProjectLifecycleAction } from '../../../features/projects/components/project-lifecycle-action.js';
import { ProjectRecentTasks } from '../../../features/projects/components/project-recent-tasks.js';
import { ProjectLoadState } from '../../../features/projects/components/project-load-state.js';
import { ProjectStatus } from '../../../features/projects/components/project-status.js';
import { ProjectTabs } from '../../../features/projects/components/project-tabs.js';
import { formatDateTime } from '../../../features/projects/format.js';
import styles from '../../../features/projects/project-pages.module.css';
import { useRouteProject } from '../../../features/projects/use-route-project.js';
import { newRunHref } from '../../../features/runs/run-display.js';

const PATHNAME = '/projects/[projectId]';

export default function ProjectOverviewPage() {
  const { projectId, status, data: project, error, reload, setData } = useRouteProject();

  if (status !== 'success') {
    return <ProjectLoadState title="Project" status={status} error={error} onRetry={reload} />;
  }

  const archived = project.status === 'archived';

  return (
    <>
      <Head>
        <title>{`${project.name} · DevPilot`}</title>
      </Head>
      <PageHeader
        title={project.name}
        description={project.description}
        actions={
          archived ? null : (
            <>
              <ButtonLink href={{ pathname: '/projects/[projectId]/settings', query: { projectId } }}>
                Edit project
              </ButtonLink>
              <ButtonLink href={newRunHref({ projectId })}>New run</ButtonLink>
            </>
          )
        }
      />
      <ProjectTabs projectId={projectId} current={PATHNAME} />

      {archived ? (
        <section className={styles.notice} aria-label="Archived project">
          <p>
            This project was archived on {formatDateTime(project.archivedAt)}. Restore it to edit it or add work to
            it.
          </p>
          <ProjectLifecycleAction project={project} onChange={setData} onStale={reload} size="sm" />
        </section>
      ) : null}

      <div className={styles.overview}>
        <section className={styles.panel} aria-labelledby="project-details">
          <h2 id="project-details" className={styles.panelTitle}>
            Details
          </h2>
          <dl className={styles.details}>
            <dt>Status</dt>
            <dd>
              <ProjectStatus status={project.status} />
            </dd>
            <dt>Tech stack</dt>
            <dd>
              {project.techStack.length > 0 ? (
                <ul className={styles.tags}>
                  {project.techStack.map((item) => (
                    <li key={item}>
                      <Badge>{item}</Badge>
                    </li>
                  ))}
                </ul>
              ) : (
                <span className={styles.muted}>Not set</span>
              )}
            </dd>
            <dt>Repository</dt>
            <dd>
              {project.repositoryUrl ? (
                <a href={project.repositoryUrl} target="_blank" rel="noopener noreferrer" className={styles.url}>
                  {project.repositoryUrl}
                </a>
              ) : (
                <span className={styles.muted}>Not set</span>
              )}
            </dd>
            <dt>Local folder</dt>
            <dd>
              {project.localPath ? (
                <code className={styles.url}>{project.localPath}</code>
              ) : (
                <span className={styles.muted}>Not set</span>
              )}
            </dd>
            <dt>Created</dt>
            <dd>
              <time dateTime={project.createdAt}>{formatDateTime(project.createdAt)}</time>
            </dd>
            <dt>Updated</dt>
            <dd>
              <time dateTime={project.updatedAt}>{formatDateTime(project.updatedAt)}</time>
            </dd>
          </dl>
        </section>

        <section className={styles.panel} aria-labelledby="project-instructions">
          <h2 id="project-instructions" className={styles.panelTitle}>
            Instructions
          </h2>
          {project.instructions ? (
            <p className={styles.instructions}>{project.instructions}</p>
          ) : (
            <p className={styles.muted}>No instructions yet. Add the context for this project in its settings.</p>
          )}
        </section>

        <ProjectRecentTasks projectId={projectId} />

        {parseGitHubRepositoryUrl(project.repositoryUrl) ? <ProjectGitHub projectId={projectId} /> : null}
      </div>
    </>
  );
}
