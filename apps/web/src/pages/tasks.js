import Head from 'next/head';

import { PageHeader } from '../components/page-header/page-header.js';
import { TaskWorkspace } from '../features/tasks/components/task-workspace.js';

export default function TasksPage() {
  return (
    <>
      <Head>
        <title>Tasks · DevPilot</title>
      </Head>
      <TaskWorkspace
        pathname="/tasks"
        header={(newTaskButton) => (
          <PageHeader title="Tasks" description="Tasks across all projects." actions={newTaskButton} />
        )}
      />
    </>
  );
}
