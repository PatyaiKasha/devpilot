import Head from 'next/head';
import Link from 'next/link';

import { ButtonLink } from '../components/button/button-link.js';
import { EmptyState } from '../components/empty-state/empty-state.js';
import { ErrorState } from '../components/error-state/error-state.js';
import { PageHeader } from '../components/page-header/page-header.js';
import { Skeleton } from '../components/skeleton/skeleton.js';
import { OverviewMetrics } from '../features/overview/components/overview-metrics.js';
import styles from '../features/overview/components/overview.module.css';
import { RecentProjects } from '../features/overview/components/recent-projects.js';
import { TaskSummaryList } from '../features/overview/components/task-summary-list.js';
import { TasksByStatus } from '../features/overview/components/tasks-by-status.js';
import { getOverview } from '../features/overview/overview-api.js';
import { ACTIVE_PROJECTS_HREF, isFirstUse, OPEN_TASKS_HREF } from '../features/overview/overview-links.js';
import { useProjectChoices } from '../features/projects/use-project-choices.js';
import { useApiResource } from '../hooks/use-api-resource.js';

/**
 * The Overview (contract §8.8, MVP plan Epic 5): counts and lists from
 * persisted projects and tasks only. No AI sessions, tokens, costs or agent
 * activity.
 */
export default function OverviewPage() {
  const overview = useApiResource('overview', (signal) => getOverview({}, { signal }));
  // Names the project of each listed task; the Overview works without them.
  const projects = useProjectChoices({ enabled: overview.status === 'success' && !isFirstUse(overview.data) });

  return (
    <>
      <Head>
        <title>Overview · DevPilot</title>
      </Head>
      <PageHeader
        title="Overview"
        description="Your workspace at a glance."
        actions={
          <>
            <ButtonLink href="/tasks">All tasks</ButtonLink>
            <ButtonLink href="/projects/new" variant="primary">
              New project
            </ButtonLink>
          </>
        }
      />
      <OverviewContent overview={overview} projectsById={projects.status === 'success' ? projects.byId : null} />
    </>
  );
}

function OverviewContent({ overview, projectsById }) {
  if (overview.status === 'loading') {
    return (
      <div className={styles.loading} role="status" aria-busy="true">
        <span className={styles.visuallyHidden}>Loading the overview…</span>
        <Skeleton variant="block" height="88px" />
        <Skeleton lines={4} />
      </div>
    );
  }
  if (overview.status === 'error') {
    return <ErrorState title="Could not load the overview" error={overview.error} onRetry={overview.reload} />;
  }

  const data = overview.data;
  if (isFirstUse(data)) {
    return (
      <EmptyState
        title="Start with your first project"
        description="DevPilot counts your projects and tasks here. Create a project, then add tasks to it, or add a task on its own."
        action={
          <div className={styles.actions}>
            <ButtonLink href="/projects/new" variant="primary">
              Create a project
            </ButtonLink>
            <ButtonLink href="/tasks">Add a task</ButtonLink>
          </div>
        }
      />
    );
  }

  return (
    <div className={styles.layout}>
      <OverviewMetrics metrics={data.metrics} />
      <div className={styles.grid}>
        <Panel
          id="my-focus"
          title="My Focus"
          hint="Open tasks: overdue first, then by priority and due date."
        >
          <TaskSummaryList
            label="My Focus"
            tasks={data.myFocusTasks}
            projectsById={projectsById}
            empty="No open tasks. Nice work."
          />
        </Panel>
        <Panel id="tasks-by-status" title="Tasks by status" link={{ href: OPEN_TASKS_HREF, label: 'All tasks' }}>
          <TasksByStatus items={data.tasksByStatus} />
        </Panel>
        <Panel id="recent-projects" title="Recent projects" link={{ href: ACTIVE_PROJECTS_HREF, label: 'All projects' }}>
          <RecentProjects projects={data.recentProjects} />
        </Panel>
        <Panel id="recent-tasks" title="Recent tasks" link={{ href: OPEN_TASKS_HREF, label: 'All tasks' }}>
          <TaskSummaryList
            label="Recent tasks"
            tasks={data.recentTasks}
            projectsById={projectsById}
            empty="No tasks yet."
          />
        </Panel>
      </div>
    </div>
  );
}

function Panel({ id, title, hint, link, children }) {
  const headingId = `${id}-title`;
  return (
    <section className={styles.panel} aria-labelledby={headingId}>
      <div className={styles.panelHeader}>
        <h2 id={headingId} className={styles.panelTitle}>
          {title}
        </h2>
        {link ? (
          <Link href={link.href} className={styles.panelLink}>
            {link.label}
          </Link>
        ) : null}
      </div>
      {hint ? <p className={styles.panelHint}>{hint}</p> : null}
      {children}
    </section>
  );
}
