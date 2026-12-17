import { useRouter } from 'next/router';
import { useState } from 'react';

import { describeError } from '../../../api/index.js';
import { Button } from '../../../components/button/button.js';
import { ButtonLink } from '../../../components/button/button-link.js';
import { EmptyState } from '../../../components/empty-state/empty-state.js';
import { ErrorState } from '../../../components/error-state/error-state.js';
import { Pagination } from '../../../components/pagination/pagination.js';
import { Skeleton } from '../../../components/skeleton/skeleton.js';
import { useToast } from '../../../components/toast/toast-provider.js';
import { useApiResource } from '../../../hooks/use-api-resource.js';
import { newProfileHref } from '../agent-profile-display.js';
import {
  clearFilters,
  DEFAULT_LIST_PARAMS,
  hasFilters,
  parseListParams,
  toRouterQuery,
} from '../agent-profile-list-query.js';
import { duplicateAgentProfile, listAgentProfiles, updateAgentProfile } from '../agent-profiles-api.js';

import styles from './agent-profile-list.module.css';
import { AgentProfileListToolbar } from './agent-profile-list-toolbar.js';
import { AgentProfileTable } from './agent-profile-table.js';

const PATHNAME = '/agents';

/** A toast for a failed in-place change, with the request ID when there is one. */
function failureToast(title, error) {
  const { message, requestId } = describeError(error);
  return { title, description: requestId ? `${message} Request ID: ${requestId}` : message, tone: 'danger' };
}

/**
 * The Agent Profiles list (contract §8.6, MVP plan Epic 7) with its toolbar
 * and the in-place Duplicate and Enable / Disable. Profiles open on their
 * own page (`/agents/[profileId]`), where they are read and edited.
 *
 * `header(newProfileButton)` renders the page header with the button.
 */
export function AgentProfileList({ header }) {
  const router = useRouter();
  const toast = useToast();
  const params = parseListParams(router.query);
  // Wait for the router: before hydration a static page has no query.
  const key = router.isReady ? JSON.stringify(params) : null;
  const list = useApiResource(key, (signal) => listAgentProfiles(params, { signal }));
  const [pendingIds, setPendingIds] = useState(() => new Set());

  function navigate(next, { replace = false } = {}) {
    const go = replace ? router.replace : router.push;
    go({ pathname: PATHNAME, query: toRouterQuery(next) }, undefined, { shallow: true, scroll: false });
  }

  /** Any change but the page starts at page 1. */
  function updateParams(changes, options) {
    navigate({ ...params, page: DEFAULT_LIST_PARAMS.page, ...changes }, options);
  }

  function setPending(profileId, pending) {
    setPendingIds((current) => {
      const next = new Set(current);
      if (pending) next.add(profileId);
      else next.delete(profileId);
      return next;
    });
  }

  /** Enable / Disable in place: the row updates when the API answers; a failure keeps the old state. */
  async function toggleEnabled(profile) {
    setPending(profile.id, true);
    try {
      const saved = await updateAgentProfile(profile.id, { isEnabled: !profile.isEnabled });
      list.setData((current) =>
        current ? { ...current, data: current.data.map((item) => (item.id === saved.id ? saved : item)) } : current,
      );
    } catch (error) {
      toast.show(failureToast(`“${profile.name}” was not ${profile.isEnabled ? 'disabled' : 'enabled'}`, error));
    } finally {
      setPending(profile.id, false);
    }
  }

  /** Duplicate: the server names the copy; the list reloads to show it where the sort puts it. */
  async function duplicate(profile) {
    setPending(profile.id, true);
    try {
      const copy = await duplicateAgentProfile(profile.id);
      toast.show({ title: 'Profile duplicated', description: copy.name, tone: 'success' });
      list.reload();
    } catch (error) {
      toast.show(failureToast(`“${profile.name}” was not duplicated`, error));
    } finally {
      setPending(profile.id, false);
    }
  }

  const filtered = hasFilters(params);

  return (
    <>
      {header(
        <ButtonLink variant="primary" href={newProfileHref()}>
          New profile
        </ButtonLink>,
      )}
      <AgentProfileListToolbar
        params={params}
        filtered={filtered}
        // Typing a search replaces the history entry instead of adding one per pause.
        onChange={(changes) => updateParams(changes, { replace: 'q' in changes || 'role' in changes })}
        onClear={() => navigate(clearFilters(params))}
      />
      <AgentProfileListContent
        list={list}
        filtered={filtered}
        onClearFilters={() => navigate(clearFilters(params))}
        onPageChange={(page) => navigate({ ...params, page })}
      >
        {(profiles) => (
          <AgentProfileTable
            profiles={profiles}
            pendingIds={pendingIds}
            onDuplicate={duplicate}
            onToggleEnabled={toggleEnabled}
          />
        )}
      </AgentProfileListContent>
    </>
  );
}

function AgentProfileListContent({ list, filtered, onClearFilters, onPageChange, children }) {
  if (list.status === 'loading') {
    return (
      <div className={styles.loading} role="status" aria-busy="true">
        <span className={styles.visuallyHidden}>Loading agent profiles…</span>
        {Array.from({ length: 5 }, (_, index) => (
          <Skeleton key={index} variant="block" height="48px" />
        ))}
      </div>
    );
  }

  if (list.status === 'error') {
    return <ErrorState title="Could not load agent profiles" error={list.error} onRetry={list.reload} />;
  }

  const { data: profiles, meta } = list.data;

  if (profiles.length > 0) {
    return (
      <>
        {children(profiles)}
        <Pagination
          label="Agent profiles pages"
          page={meta.page}
          totalPages={meta.totalPages}
          totalItems={meta.totalItems}
          onPageChange={onPageChange}
        />
      </>
    );
  }

  // A page past the end, e.g. after a shared link to a later page.
  if (meta.totalItems > 0) {
    return (
      <EmptyState
        title="This page is empty"
        description="There are fewer profiles than when this page was opened."
        action={<Button onClick={() => onPageChange(DEFAULT_LIST_PARAMS.page)}>Go to the first page</Button>}
      />
    );
  }

  if (filtered) {
    return (
      <EmptyState
        title="No profiles match these filters"
        description="Change or clear the search and filters to see more profiles. The role filter matches the whole role, case included."
        action={<Button onClick={onClearFilters}>Clear filters</Button>}
      />
    );
  }

  return (
    <EmptyState
      title="No agent profiles yet"
      description="Save reusable configurations: instructions, a preferred tool and model, and the projects and documents they refer to."
      action={
        <ButtonLink variant="primary" href={newProfileHref()}>
          Create a profile
        </ButtonLink>
      }
    />
  );
}
