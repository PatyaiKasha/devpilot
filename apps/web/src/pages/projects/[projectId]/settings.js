import Head from 'next/head';

import { isApiError } from '../../../api/index.js';
import { PageHeader } from '../../../components/page-header/page-header.js';
import { useToast } from '../../../components/toast/toast-provider.js';
import { ProjectForm } from '../../../features/projects/components/project-form.js';
import { ProjectLifecycleAction } from '../../../features/projects/components/project-lifecycle-action.js';
import { ProjectLoadState } from '../../../features/projects/components/project-load-state.js';
import { ProjectTabs } from '../../../features/projects/components/project-tabs.js';
import { changedFields, projectToFormValues } from '../../../features/projects/project-form-values.js';
import styles from '../../../features/projects/project-pages.module.css';
import { updateProject } from '../../../features/projects/projects-api.js';
import { useRouteProject } from '../../../features/projects/use-route-project.js';

const PATHNAME = '/projects/[projectId]/settings';

export default function ProjectSettingsPage() {
  const toast = useToast();
  const { projectId, status, data: project, error, reload, setData } = useRouteProject();

  if (status !== 'success') {
    return <ProjectLoadState title="Project settings" status={status} error={error} onRetry={reload} />;
  }

  const archived = project.status === 'archived';

  async function save(input) {
    const changes = changedFields(project, input);
    // Only whitespace changed: the trimmed values equal the saved ones.
    if (Object.keys(changes).length === 0) {
      toast.show({ title: 'No changes to save' });
      return;
    }
    try {
      const updated = await updateProject(projectId, changes);
      setData(updated);
      toast.show({ title: 'Changes saved', tone: 'success' });
    } catch (caught) {
      // Archived elsewhere since this page loaded (G-07): show the current state.
      if (isApiError(caught, 'ALREADY_ARCHIVED')) reload();
      throw caught;
    }
  }

  return (
    <>
      <Head>
        <title>{`Settings · ${project.name} · DevPilot`}</title>
      </Head>
      <PageHeader title="Project settings" description={project.name} />
      <ProjectTabs projectId={projectId} current={PATHNAME} />

      {archived ? (
        <section className={styles.notice} aria-label="Archived project">
          <p>This project is archived. Restore it to edit its settings.</p>
        </section>
      ) : null}

      <ProjectForm
        // A new version of the project resets the form to its saved values.
        key={project.updatedAt}
        initialValues={projectToFormValues(project)}
        submitLabel="Save changes"
        requireChanges
        disabled={archived}
        onSubmit={save}
      />

      <section className={styles.section} aria-labelledby="project-lifecycle">
        <h2 id="project-lifecycle" className={styles.sectionTitle}>
          {archived ? 'Restore project' : 'Archive project'}
        </h2>
        <p className={styles.sectionText}>
          {archived
            ? 'Restoring returns the project to the active project list and makes it editable again.'
            : 'Archiving hides the project from the default project list and makes it read-only. Its tasks and documents are kept, and you can restore it at any time.'}
        </p>
        <div className={styles.sectionAction}>
          <ProjectLifecycleAction project={project} onChange={setData} onStale={reload} />
        </div>
      </section>
    </>
  );
}
