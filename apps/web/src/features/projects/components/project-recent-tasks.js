import Link from 'next/link';

import { ErrorState } from '../../../components/error-state/error-state.js';
import { Skeleton } from '../../../components/skeleton/skeleton.js';
import { useApiResource } from '../../../hooks/use-api-resource.js';
import { TaskSummaryList } from '../../overview/components/task-summary-list.js';
import { listTasks } from '../../tasks/tasks-api.js';
import styles from '../project-pages.module.css';

export const RECENT_TASKS_LIMIT = 5;

/**
 * A project's most recently updated tasks (archived ones are never listed,
 * G-06), with a link to its Tasks tab, on the project's overview tab.
 */
export function ProjectRecentTasks({ projectId }) {
  const tasks = useApiResource(`recent-tasks:${projectId}`, (signal) =>
    listTasks(
      { projectId, sortBy: 'updatedAt', sortOrder: 'desc', page: 1, pageSize: RECENT_TASKS_LIMIT },
      { signal },
    ),
  );

  return (
    <section className={styles.panel} aria-labelledby="project-recent-tasks">
      <div className={styles.panelHeader}>
        <h2 id="project-recent-tasks" className={styles.panelTitle}>
          Recent tasks
        </h2>
        <Link href={{ pathname: '/projects/[projectId]/tasks', query: { projectId } }} className={styles.panelLink}>
          All tasks
        </Link>
      </div>
      <RecentTasksContent tasks={tasks} />
    </section>
  );
}

function RecentTasksContent({ tasks }) {
  if (tasks.status === 'loading') {
    return (
      <div role="status" aria-busy="true">
        <span className={styles.visuallyHidden}>Loading tasks…</span>
        <Skeleton lines={3} />
      </div>
    );
  }
  if (tasks.status === 'error') {
    return <ErrorState title="Could not load the tasks" headingLevel={3} error={tasks.error} onRetry={tasks.reload} />;
  }
  return <TaskSummaryList label="Recent tasks" tasks={tasks.data.data} empty="No tasks in this project yet." />;
}
