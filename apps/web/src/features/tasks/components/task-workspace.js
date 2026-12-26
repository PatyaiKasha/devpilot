import { useRouter } from 'next/router';
import { useState } from 'react';

import { describeError, ERROR_CODE_MESSAGES, isApiError } from '../../../api/index.js';
import { Button } from '../../../components/button/button.js';
import { EmptyState } from '../../../components/empty-state/empty-state.js';
import { ErrorState } from '../../../components/error-state/error-state.js';
import { Pagination } from '../../../components/pagination/pagination.js';
import { Skeleton } from '../../../components/skeleton/skeleton.js';
import { useToast } from '../../../components/toast/toast-provider.js';
import { useApiResource } from '../../../hooks/use-api-resource.js';
import { useLinkedRecord } from '../../../hooks/use-linked-record.js';
import { clearFilters, DEFAULT_LIST_PARAMS, hasFilters, parseListParams, toRouterQuery } from '../task-list-query.js';
import { changeTaskStatus, getTask, listTasks, updateTask } from '../tasks-api.js';
import { useProjectChoices } from '../../projects/use-project-choices.js';

import { JiraImportDialog } from './jira-import-dialog.js';
import { TaskArchiveDialog } from './task-archive-dialog.js';
import { TaskDeleteDialog } from './task-delete-dialog.js';
import { TaskListToolbar } from './task-list-toolbar.js';
import { TaskPanel } from './task-panel.js';
import { TaskTable } from './task-table.js';
import styles from './task-workspace.module.css';

/**
 * A Tasks list with its toolbar, the create/edit panel, archiving and
 * deleting (contract §8.2), shared by the global Tasks page and a project's Tasks tab.
 *
 * - `pathname`: the page pattern the list state is kept in (its URL query).
 * - `projectId`: set on a project's tab: the list shows that project only and
 *   a new task starts in it; leave it out for every task.
 * - `canCreate`: false hides "New task" and "Import from Jira" (an archived
 *   project, contract §7.2).
 * - `header(actions)` renders the page header with these buttons.
 */
export function TaskWorkspace({ pathname, projectId, canCreate = true, header }) {
  const router = useRouter();
  const toast = useToast();
  const scope = projectId === undefined ? {} : { projectId };
  const params = parseListParams(router.query, scope);
  // Wait for the router: before hydration a static page has no query.
  const key = router.isReady ? JSON.stringify(params) : null;
  const list = useApiResource(key, (signal) => listTasks(params, { signal }));
  const projects = useProjectChoices();
  const [panel, setPanel] = useState(null);
  const [importing, setImporting] = useState(false);
  const [archiving, setArchiving] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const [pendingIds, setPendingIds] = useState(() => new Set());
  // A search result links here as `/tasks?taskId=…` (G-21): open that task.
  useLinkedRecord({
    param: 'taskId',
    load: (taskId, signal) => getTask(taskId, { signal }),
    onOpen: (task) => setPanel({ mode: 'edit', task }),
    failureTitle: 'The task could not be opened',
  });

  /** Shows the list with `changes` applied; any change but the page starts at page 1. */
  function navigate(next, { replace = false } = {}) {
    const go = replace ? router.replace : router.push;
    go({ pathname, query: toRouterQuery(next, scope) }, undefined, { shallow: true, scroll: false });
  }

  function updateParams(changes, options) {
    navigate({ ...params, page: DEFAULT_LIST_PARAMS.page, ...changes }, options);
  }

  function replaceTask(task) {
    list.setData((current) =>
      current ? { ...current, data: current.data.map((item) => (item.id === task.id ? task : item)) } : current,
    );
  }

  function setPending(taskId, pending) {
    setPendingIds((current) => {
      const next = new Set(current);
      if (pending) next.add(taskId);
      else next.delete(taskId);
      return next;
    });
  }

  /** Inline status or priority change: the row updates when the API answers; a failure keeps the old value. */
  async function saveInline(task, save, what) {
    setPending(task.id, true);
    try {
      replaceTask(await save());
    } catch (error) {
      if (isApiError(error, 'ALREADY_ARCHIVED')) {
        toast.show({ title: ERROR_CODE_MESSAGES.ALREADY_ARCHIVED, description: 'The list has been refreshed.' });
        list.reload();
      } else {
        const { message, requestId } = describeError(error);
        toast.show({
          title: `The ${what} of “${task.title}” was not changed`,
          description: requestId ? `${message} Request ID: ${requestId}` : message,
          tone: 'danger',
        });
      }
    } finally {
      setPending(task.id, false);
    }
  }

  const filtered = hasFilters(params, scope);
  const actions = canCreate ? (
    <>
      <Button onClick={() => setImporting(true)}>Import from Jira</Button>
      <Button variant="primary" onClick={() => setPanel({ mode: 'create', projectId: projectId ?? null })}>
        New task
      </Button>
    </>
  ) : null;

  return (
    <>
      {header(actions)}
      <TaskListToolbar
        params={params}
        projects={projectId === undefined ? projects.projects : null}
        filtered={filtered}
        // Typing a search replaces the history entry instead of adding one per pause.
        onChange={(changes) => updateParams(changes, { replace: 'q' in changes })}
        onClear={() => navigate(clearFilters(params, scope))}
      />
      <TaskListContent
        list={list}
        filtered={filtered}
        inProject={projectId !== undefined}
        canCreate={canCreate}
        onCreate={() => setPanel({ mode: 'create', projectId: projectId ?? null })}
        onClearFilters={() => navigate(clearFilters(params, scope))}
        onPageChange={(page) => navigate({ ...params, page })}
      >
        {(tasks) => (
          <TaskTable
            tasks={tasks}
            projectsById={projectId === undefined ? projects.byId : null}
            pendingIds={pendingIds}
            onOpen={(task) => setPanel({ mode: 'edit', task })}
            onStatusChange={(task, status) => saveInline(task, () => changeTaskStatus(task.id, status), 'status')}
            onPriorityChange={(task, priority) => saveInline(task, () => updateTask(task.id, { priority }), 'priority')}
            onArchive={setArchiving}
            onDelete={setDeleting}
          />
        )}
      </TaskListContent>
      <JiraImportDialog
        open={importing}
        onClose={() => setImporting(false)}
        onImported={(jiraImport) => {
          setImporting(false);
          setPanel({ mode: 'create', projectId: projectId ?? null, jiraImport });
        }}
      />
      <TaskPanel
        panel={panel}
        projects={projects.projects}
        onClose={() => setPanel(null)}
        onSaved={() => {
          setPanel(null);
          list.reload();
        }}
        onDelete={setDeleting}
      />
      <TaskArchiveDialog
        task={archiving}
        onClose={() => setArchiving(null)}
        onArchived={() => {
          setArchiving(null);
          list.reload();
        }}
      />
      <TaskDeleteDialog
        task={deleting}
        onClose={() => setDeleting(null)}
        onDeleted={() => {
          setDeleting(null);
          setPanel(null); // open when the task was deleted from its panel
          list.reload();
        }}
      />
    </>
  );
}

function TaskListContent({ list, filtered, inProject, canCreate, onCreate, onClearFilters, onPageChange, children }) {
  if (list.status === 'loading') {
    return (
      <div className={styles.loading} role="status" aria-busy="true">
        <span className={styles.visuallyHidden}>Loading tasks…</span>
        {Array.from({ length: 5 }, (_, index) => (
          <Skeleton key={index} variant="block" height="48px" />
        ))}
      </div>
    );
  }

  if (list.status === 'error') {
    return <ErrorState title="Could not load tasks" error={list.error} onRetry={list.reload} />;
  }

  const { data: tasks, meta } = list.data;

  if (tasks.length > 0) {
    return (
      <>
        {children(tasks)}
        <Pagination
          label="Tasks pages"
          page={meta.page}
          totalPages={meta.totalPages}
          totalItems={meta.totalItems}
          onPageChange={onPageChange}
        />
      </>
    );
  }

  // A page past the end, e.g. after the last task of that page was archived or deleted.
  if (meta.totalItems > 0) {
    return (
      <EmptyState
        title="This page is empty"
        description="There are fewer tasks than when this page was opened."
        action={<Button onClick={() => onPageChange(DEFAULT_LIST_PARAMS.page)}>Go to the first page</Button>}
      />
    );
  }

  if (filtered) {
    return (
      <EmptyState
        title="No tasks match these filters"
        description="Change or clear the search and filters to see more tasks."
        action={<Button onClick={onClearFilters}>Clear filters</Button>}
      />
    );
  }

  const action = canCreate ? (
    <Button variant="primary" onClick={onCreate}>
      Create task
    </Button>
  ) : null;

  if (inProject) {
    return (
      <EmptyState
        title="No tasks in this project"
        description={
          canCreate
            ? 'Add the work to do in this project: give each task a priority and, if it has one, a due date.'
            : 'This project is archived. Restore it to add tasks.'
        }
        action={action}
      />
    );
  }

  return (
    <EmptyState
      title="No tasks yet"
      description="Create a task for a project, or one without a project for anything else on your list."
      action={action}
    />
  );
}
