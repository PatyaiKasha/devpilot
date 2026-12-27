import Head from 'next/head';
import { useRouter } from 'next/router';

import { ButtonLink } from '../../components/button/button-link.js';
import { EmptyState } from '../../components/empty-state/empty-state.js';
import { ErrorState } from '../../components/error-state/error-state.js';
import { PageHeader } from '../../components/page-header/page-header.js';
import { Skeleton } from '../../components/skeleton/skeleton.js';
import { newProfileHref } from '../../features/agent-profiles/agent-profile-display.js';
import { useProjectChoices } from '../../features/projects/use-project-choices.js';
import { RunForm } from '../../features/runs/components/run-form.js';
import { WorkerNotice } from '../../features/runs/components/worker-notice.js';
import styles from '../../features/runs/components/run-page.module.css';
import { parseAgentsParam } from '../../features/runs/run-agents.js';
import { runHref } from '../../features/runs/run-display.js';
import { emptyRunFormValues } from '../../features/runs/run-form-values.js';
import { createRun } from '../../features/runs/runs-api.js';
import { useProfileChoices } from '../../features/runs/use-profile-choices.js';
import { useWorkerState } from '../../features/runs/use-worker-state.js';

/**
 * The form of a new run. `?projectId=`, `?agentProfileId=`, `?taskId=` and
 * `?agents=` (links from a project, a profile, a task or an earlier run) fill it in.
 */
export default function NewRunPage() {
  const router = useRouter();
  const projects = useProjectChoices();
  const { profiles, ...profileList } = useProfileChoices();

  async function start(input) {
    await router.push(runHref(await createRun(input)));
  }

  let content;
  if (!router.isReady || projects.status === 'loading' || profileList.status === 'loading') {
    content = (
      <div role="status" aria-busy="true">
        <span className={styles.visuallyHidden}>Loading…</span>
        <Skeleton lines={6} />
      </div>
    );
  } else if (projects.status === 'error') {
    content = <ErrorState title="Could not load projects" error={projects.error} onRetry={projects.reload} />;
  } else if (profileList.status === 'error') {
    content = <ErrorState title="Could not load agent profiles" error={profileList.error} onRetry={profileList.reload} />;
  } else {
    content = (
      <NewRun
        query={router.query}
        projects={projects.projects}
        profiles={profiles}
        onSubmit={start}
        onCancel={() => router.push('/runs')}
      />
    );
  }

  return (
    <>
      <Head>
        <title>New run · DevPilot</title>
      </Head>
      <PageHeader title="New run" description="Start an agent profile on a project. Claude Code does the work on this computer." />
      {content}
    </>
  );
}

const queryId = (value) => (typeof value === 'string' && value !== '' ? value : undefined);

/** The form with the linked records filled in, or what is missing to start any run. */
function NewRun({ query, projects, profiles, onSubmit, onCancel }) {
  const { worker } = useWorkerState();
  const activeProjects = projects.filter((project) => project.status === 'active');
  const enabledProfiles = profiles.filter((profile) => profile.isEnabled);

  if (activeProjects.length === 0) {
    return (
      <EmptyState
        title="No active projects"
        description="A run needs a project with a local folder."
        action={<ButtonLink href="/projects/new">Create a project</ButtonLink>}
      />
    );
  }
  if (enabledProfiles.length === 0) {
    return (
      <EmptyState
        title="No enabled agent profiles"
        description="A run needs an enabled profile: its instructions tell the agent how to work."
        action={
          profiles.length > 0 ? (
            <ButtonLink href="/agents">Go to Agents</ButtonLink>
          ) : (
            <ButtonLink href={newProfileHref()}>Create a profile</ButtonLink>
          )
        }
      />
    );
  }

  const linked = { projectId: queryId(query.projectId), agentProfileId: queryId(query.agentProfileId) };
  const project = activeProjects.find((item) => item.id === linked.projectId);
  const profile = enabledProfiles.find((item) => item.id === linked.agentProfileId);
  const { agents, leftOut } = parseAgentsParam(query.agents, { profiles: enabledProfiles, agentProfileId: profile?.id });
  return (
    <>
      <WorkerNotice worker={worker} />
      {linked.projectId && !project ? (
        <p className={styles.notice}>The linked project is archived or does not exist. Choose another one, or restore it first.</p>
      ) : null}
      {linked.agentProfileId && !profile ? (
        <p className={styles.notice}>The linked profile is disabled or does not exist. Choose another one, or enable it first.</p>
      ) : null}
      {leftOut ? (
        <p className={styles.notice}>Some of the linked other agents are disabled or do not exist. They were left out.</p>
      ) : null}
      <RunForm
        initialValues={emptyRunFormValues({
          projectId: project?.id,
          agentProfileId: profile?.id,
          agents,
          taskId: queryId(query.taskId),
        })}
        projects={activeProjects}
        profiles={enabledProfiles}
        onSubmit={onSubmit}
        onCancel={onCancel}
      />
    </>
  );
}
