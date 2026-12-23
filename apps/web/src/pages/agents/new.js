import Head from 'next/head';
import Link from 'next/link';
import { useRouter } from 'next/router';

import { listAll } from '../../api/index.js';
import { ErrorState } from '../../components/error-state/error-state.js';
import { Select } from '../../components/form/select.js';
import { PageHeader } from '../../components/page-header/page-header.js';
import { Skeleton } from '../../components/skeleton/skeleton.js';
import { useToast } from '../../components/toast/toast-provider.js';
import { CONFIGURATION_NOTICE, newProfileHref, profileHref } from '../../features/agent-profiles/agent-profile-display.js';
import {
  emptyAgentProfileFormValues,
  templateToFormValues,
} from '../../features/agent-profiles/agent-profile-form-values.js';
import { createAgentProfile, getAgentProfile, listAgentProfiles } from '../../features/agent-profiles/agent-profiles-api.js';
import { AgentProfileForm } from '../../features/agent-profiles/components/agent-profile-form.js';
import styles from '../../features/agent-profiles/components/agent-profile-page.module.css';
import {
  availableReferenceIds,
  useReferenceChoices,
} from '../../features/agent-profiles/use-reference-choices.js';
import { useApiResource } from '../../hooks/use-api-resource.js';
import { useConfirmLeave } from '../../unsaved-changes/unsaved-changes-provider.js';

const BLANK = '';

/**
 * The editor of a new profile. "Start from" fills the form from an existing
 * profile, such as a starter profile (`?from=<profileId>`); the copy gets its
 * own name and is saved as a new configuration. Without it the form is blank.
 */
export default function NewAgentProfilePage() {
  const router = useRouter();
  const toast = useToast();
  const confirmLeave = useConfirmLeave();
  const from = typeof router.query.from === 'string' && router.query.from !== '' ? router.query.from : null;
  const choices = useReferenceChoices();
  const templates = useApiResource('agent-profile-templates', (signal) =>
    listAll(listAgentProfiles, { sortBy: 'name', sortOrder: 'asc' }, { signal }),
  );
  const template = useApiResource(router.isReady && from ? `template:${from}` : null, (signal) =>
    getAgentProfile(from, { signal }),
  );

  async function create(input) {
    const profile = await createAgentProfile(input);
    toast.show({ title: 'Profile created', description: profile.name, tone: 'success' });
    await router.push(profileHref(profile));
  }

  function chooseTemplate(event) {
    const id = event.target.value;
    confirmLeave(() =>
      router.replace(newProfileHref(id === BLANK ? null : { id }), undefined, { shallow: true, scroll: false }),
    );
  }

  const templateOptions = (templates.status === 'success' ? templates.data : []).map((profile) => ({
    value: profile.id,
    label: profile.name,
  }));
  if (from && !templateOptions.some((option) => option.value === from)) {
    templateOptions.push({ value: from, label: template.data?.name ?? 'Selected profile' });
  }

  const waiting = !router.isReady || choices.status === 'loading' || (from !== null && template.status === 'loading');
  const templateFailed = from !== null && template.status === 'error';
  let content;
  if (waiting) {
    content = (
      <div role="status" aria-busy="true">
        <span className={styles.visuallyHidden}>Loading…</span>
        <Skeleton lines={6} />
      </div>
    );
  } else if (choices.status === 'error') {
    content = <ErrorState title="Could not load tools, models, projects and documents" error={choices.error} onRetry={choices.reload} />;
  } else if (templateFailed) {
    content = (
      <div className={styles.notFound}>
        <ErrorState title="Could not load the profile to start from" error={template.error} onRetry={template.reload} />
        <Link href={newProfileHref()}>Start from a blank profile</Link>
      </div>
    );
  } else {
    const initialValues = from
      ? templateToFormValues(template.data, availableReferenceIds(choices))
      : emptyAgentProfileFormValues();
    content = (
      <AgentProfileForm
        // A new starting point starts a new form.
        key={from ?? BLANK}
        initialValues={initialValues}
        choices={choices}
        submitLabel="Create profile"
        onSubmit={create}
        onCancel={() => router.push('/agents')}
      />
    );
  }

  return (
    <>
      <Head>
        <title>New agent profile · DevPilot</title>
      </Head>
      <PageHeader title="New agent profile" description={CONFIGURATION_NOTICE} />
      <Select
        label="Start from"
        className={styles.template}
        hint="Fill the form from an existing profile, such as a starter profile. Replaces what is in the form."
        placeholder="Blank profile"
        options={templateOptions}
        value={from ?? BLANK}
        disabled={waiting}
        onChange={chooseTemplate}
      />
      {content}
    </>
  );
}
