import Head from 'next/head';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { useState } from 'react';

import { describeError, isApiError } from '../../api/index.js';
import { Badge } from '../../components/badge/badge.js';
import { StatusIndicator } from '../../components/badge/status-indicator.js';
import { Button } from '../../components/button/button.js';
import { ButtonLink } from '../../components/button/button-link.js';
import { ErrorState } from '../../components/error-state/error-state.js';
import { PageHeader } from '../../components/page-header/page-header.js';
import { Skeleton } from '../../components/skeleton/skeleton.js';
import { useToast } from '../../components/toast/toast-provider.js';
import {
  CONFIGURATION_NOTICE,
  enabledDisplay,
  newProfileHref,
  profileHref,
  referenceItems,
} from '../../features/agent-profiles/agent-profile-display.js';
import { changedFields, profileToFormValues } from '../../features/agent-profiles/agent-profile-form-values.js';
import {
  duplicateAgentProfile,
  getAgentProfile,
  updateAgentProfile,
} from '../../features/agent-profiles/agent-profiles-api.js';
import { AgentProfileForm } from '../../features/agent-profiles/components/agent-profile-form.js';
import styles from '../../features/agent-profiles/components/agent-profile-page.module.css';
import { newRunHref } from '../../features/runs/run-display.js';
import { useReferenceChoices } from '../../features/agent-profiles/use-reference-choices.js';
import { documentHref } from '../../features/knowledge/knowledge-display.js';
import { formatDateTime } from '../../features/projects/format.js';
import { useApiResource } from '../../hooks/use-api-resource.js';
import { useEditFocus } from '../../hooks/use-edit-focus.js';
import { useConfirmLeave } from '../../unsaved-changes/unsaved-changes-provider.js';

function failureDescription(error) {
  const { message, requestId } = describeError(error);
  return requestId ? `${message} Request ID: ${requestId}` : message;
}

/**
 * An agent profile: read its configuration, edit it, enable or disable it,
 * duplicate it, or start a new profile from it. "New run" opens the run form
 * with an enabled profile chosen; nothing runs from here.
 */
export default function AgentProfilePage() {
  const router = useRouter();
  const toast = useToast();
  const confirmLeave = useConfirmLeave();
  const { profileId } = router.query;
  const id = router.isReady && typeof profileId === 'string' && profileId !== '' ? profileId : null;
  const { status, data: profile, error, reload, setData } = useApiResource(id, (signal) =>
    getAgentProfile(id, { signal }),
  );
  const choices = useReferenceChoices();
  const [editing, setEditing] = useState(false);
  const { formContainerRef, editButtonRef } = useEditFocus(editing);
  const [pending, setPending] = useState(null);

  if (status !== 'success') {
    return <ProfileLoadState status={status} error={error} onRetry={reload} />;
  }

  async function save(input) {
    const changes = changedFields(profile, input);
    // Only the spelling changed (e.g. spaces around a comma): nothing to save.
    if (Object.keys(changes).length === 0) {
      setEditing(false);
      return;
    }
    const updated = await updateAgentProfile(profile.id, changes);
    setData(updated);
    setEditing(false);
    toast.show({ title: 'Profile saved', description: updated.name, tone: 'success' });
  }

  async function toggleEnabled() {
    setPending('toggle');
    try {
      setData(await updateAgentProfile(profile.id, { isEnabled: !profile.isEnabled }));
    } catch (caught) {
      toast.show({
        title: `“${profile.name}” was not ${profile.isEnabled ? 'disabled' : 'enabled'}`,
        description: failureDescription(caught),
        tone: 'danger',
      });
    } finally {
      setPending(null);
    }
  }

  async function duplicate() {
    setPending('duplicate');
    try {
      const copy = await duplicateAgentProfile(profile.id);
      toast.show({ title: 'Profile duplicated', description: copy.name, tone: 'success' });
      await router.push(profileHref(copy));
    } catch (caught) {
      toast.show({ title: `“${profile.name}” was not duplicated`, description: failureDescription(caught), tone: 'danger' });
    } finally {
      setPending(null);
    }
  }

  return (
    <>
      <Head>
        <title>{`${profile.name} · Agents · DevPilot`}</title>
      </Head>
      <PageHeader
        title={editing ? 'Edit agent profile' : profile.name}
        description={editing ? profile.name : (profile.description ?? undefined)}
        actions={
          editing ? null : (
            <>
              <Button ref={editButtonRef} onClick={() => setEditing(true)} disabled={pending !== null}>
                Edit
              </Button>
              <Button onClick={duplicate} loading={pending === 'duplicate'} disabled={pending === 'toggle'}>
                Duplicate
              </Button>
              <Button onClick={toggleEnabled} loading={pending === 'toggle'} disabled={pending === 'duplicate'}>
                {profile.isEnabled ? 'Disable' : 'Enable'}
              </Button>
              <ButtonLink href={newProfileHref(profile)}>Use as template</ButtonLink>
              {profile.isEnabled ? (
                <ButtonLink href={newRunHref({ agentProfileId: profile.id })}>New run</ButtonLink>
              ) : null}
            </>
          )
        }
      />

      <p className={styles.notice}>{CONFIGURATION_NOTICE}</p>

      {editing ? (
        <div ref={formContainerRef}>
          <EditForm profile={profile} choices={choices} onSubmit={save} onCancel={() => confirmLeave(() => setEditing(false))} />
        </div>
      ) : (
        <ProfileView profile={profile} choices={choices} />
      )}
    </>
  );
}

function EditForm({ profile, choices, onSubmit, onCancel }) {
  if (choices.status === 'loading') {
    return (
      <div role="status" aria-busy="true">
        <span className={styles.visuallyHidden}>Loading…</span>
        <Skeleton lines={6} />
      </div>
    );
  }
  if (choices.status === 'error') {
    return (
      <ErrorState
        title="Could not load tools, models, projects and documents"
        error={choices.error}
        onRetry={choices.reload}
      />
    );
  }
  return (
    <AgentProfileForm
      initialValues={profileToFormValues(profile)}
      choices={choices}
      submitLabel="Save changes"
      requireChanges
      onSubmit={onSubmit}
      onCancel={onCancel}
    />
  );
}

function ProfileView({ profile, choices }) {
  const loading = choices.status === 'loading';
  const unknown = (label) => (loading ? 'Loading…' : label);
  const state = enabledDisplay(profile.isEnabled);
  const tool = choices.toolsById.get(profile.preferredToolId);
  const model = choices.modelsById.get(profile.preferredModelId);
  const provider = model ? choices.providersById.get(model.providerId) : null;

  const projects = referenceItems(
    profile.projectIds,
    choices.projectsById,
    (project) => ({
      label: project.status === 'archived' ? `${project.name} (archived)` : project.name,
      href: { pathname: '/projects/[projectId]', query: { projectId: project.id } },
    }),
    unknown('Unavailable project'),
  );
  const documents = referenceItems(
    profile.knowledgeDocumentIds,
    choices.documentsById,
    (document) => ({ label: document.title, href: documentHref(document) }),
    unknown('Archived or unavailable document'),
  );

  return (
    <div className={styles.layout}>
      <div className={styles.main}>
        <section className={styles.card} aria-labelledby="profile-instructions">
          <h2 id="profile-instructions" className={styles.cardTitle}>
            Instructions
          </h2>
          <p className={styles.instructions}>{profile.instructions}</p>
        </section>
        <ReferenceSection id="profile-projects" title="Projects" items={projects} empty="No projects." />
        <ReferenceSection
          id="profile-documents"
          title="Knowledge documents"
          items={documents}
          empty="No knowledge documents."
        />
      </div>

      <aside className={styles.card} aria-labelledby="profile-details">
        <h2 id="profile-details" className={styles.cardTitle}>
          Details
        </h2>
        <dl className={styles.meta}>
          <dt>Role</dt>
          <dd>{profile.role}</dd>
          <dt>State</dt>
          <dd>
            <StatusIndicator tone={state.tone} label={state.label} />
          </dd>
          <dt>Preferred tool</dt>
          <dd>
            {profile.preferredToolId === null ? (
              <span className={styles.muted}>No preference</span>
            ) : tool ? (
              <Link href="/tools">{tool.name}</Link>
            ) : (
              <span className={styles.muted}>{unknown('Unavailable tool')}</span>
            )}
          </dd>
          <dt>Preferred model</dt>
          <dd>
            {profile.preferredModelId === null ? (
              <span className={styles.muted}>No preference</span>
            ) : model ? (
              <Link href="/models">{provider ? `${model.name} · ${provider.name}` : model.name}</Link>
            ) : (
              <span className={styles.muted}>{unknown('Unavailable model')}</span>
            )}
          </dd>
          <dt>Capabilities</dt>
          <dd>
            {profile.capabilities.length > 0 ? (
              <ul className={styles.tags}>
                {profile.capabilities.map((item) => (
                  <li key={item}>
                    <Badge>{item}</Badge>
                  </li>
                ))}
              </ul>
            ) : (
              <span className={styles.muted}>None</span>
            )}
          </dd>
          <dt>Created</dt>
          <dd>
            <time dateTime={profile.createdAt}>{formatDateTime(profile.createdAt)}</time>
          </dd>
          <dt>Updated</dt>
          <dd>
            <time dateTime={profile.updatedAt}>{formatDateTime(profile.updatedAt)}</time>
          </dd>
        </dl>
      </aside>
    </div>
  );
}

function ReferenceSection({ id, title, items, empty }) {
  return (
    <section className={styles.card} aria-labelledby={id}>
      <h2 id={id} className={styles.cardTitle}>
        {title}
      </h2>
      {items.length === 0 ? (
        <p className={styles.muted}>{empty}</p>
      ) : (
        <ul className={styles.references}>
          {items.map((item) => (
            <li key={item.id}>
              {item.href ? <Link href={item.href}>{item.label}</Link> : <span className={styles.muted}>{item.label}</span>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function ProfileLoadState({ status, error, onRetry }) {
  return (
    <>
      <Head>
        <title>Agent profile · Agents · DevPilot</title>
      </Head>
      <PageHeader title="Agent profile" />
      {status === 'loading' ? (
        <div className={styles.loading} role="status" aria-busy="true">
          <span className={styles.visuallyHidden}>Loading the profile…</span>
          <Skeleton width="40%" />
          <Skeleton lines={6} />
        </div>
      ) : isApiError(error, 'RESOURCE_NOT_FOUND') ? (
        <div className={styles.notFound}>
          <ErrorState title="Profile not found" error={error} />
          <Link href="/agents">Back to Agents</Link>
        </div>
      ) : (
        <ErrorState title="Could not load the profile" error={error} onRetry={onRetry} />
      )}
    </>
  );
}
