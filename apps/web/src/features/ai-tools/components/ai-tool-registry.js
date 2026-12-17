import { useRouter } from 'next/router';
import { useState } from 'react';

import { describeError } from '../../../api/index.js';
import { Button } from '../../../components/button/button.js';
import { EmptyState } from '../../../components/empty-state/empty-state.js';
import { ErrorState } from '../../../components/error-state/error-state.js';
import { Pagination } from '../../../components/pagination/pagination.js';
import { Skeleton } from '../../../components/skeleton/skeleton.js';
import { useToast } from '../../../components/toast/toast-provider.js';
import { useApiResource } from '../../../hooks/use-api-resource.js';
import { useLinkedRecord } from '../../../hooks/use-linked-record.js';
import { clearFilters, DEFAULT_LIST_PARAMS, hasFilters, parseListParams, toRouterQuery } from '../ai-tool-list-query.js';
import { getAiTool, listAiTools, updateAiTool } from '../ai-tools-api.js';

import { AiToolListToolbar } from './ai-tool-list-toolbar.js';
import { AiToolPanel } from './ai-tool-panel.js';
import styles from './ai-tool-registry.module.css';
import { AiToolTable } from './ai-tool-table.js';

const PATHNAME = '/tools';

/**
 * The AI Tools registry (contract §8.3, MVP plan Epic 6): the list with its
 * toolbar, the add/edit panel and the in-place Enable / Disable. A registry
 * entry is reference data, not a working integration (architecture §6.3).
 *
 * `header(newToolButton)` renders the page header with the button.
 */
export function AiToolRegistry({ header }) {
  const router = useRouter();
  const toast = useToast();
  const params = parseListParams(router.query);
  // Wait for the router: before hydration a static page has no query.
  const key = router.isReady ? JSON.stringify(params) : null;
  const list = useApiResource(key, (signal) => listAiTools(params, { signal }));
  const [panel, setPanel] = useState(null);
  const [pendingIds, setPendingIds] = useState(() => new Set());
  // A search result links here as `/tools?toolId=…` (G-21): open that tool.
  useLinkedRecord({
    param: 'toolId',
    load: (toolId, signal) => getAiTool(toolId, { signal }),
    onOpen: (tool) => setPanel({ mode: 'edit', tool }),
    failureTitle: 'The tool could not be opened',
  });

  function navigate(next, { replace = false } = {}) {
    const go = replace ? router.replace : router.push;
    go({ pathname: PATHNAME, query: toRouterQuery(next) }, undefined, { shallow: true, scroll: false });
  }

  /** Any change but the page starts at page 1. */
  function updateParams(changes, options) {
    navigate({ ...params, page: DEFAULT_LIST_PARAMS.page, ...changes }, options);
  }

  function setPending(toolId, pending) {
    setPendingIds((current) => {
      const next = new Set(current);
      if (pending) next.add(toolId);
      else next.delete(toolId);
      return next;
    });
  }

  /** Enable / Disable in place: the row updates when the API answers; a failure keeps the old state. */
  async function toggleEnabled(tool) {
    setPending(tool.id, true);
    try {
      const saved = await updateAiTool(tool.id, { isEnabled: !tool.isEnabled });
      list.setData((current) =>
        current ? { ...current, data: current.data.map((item) => (item.id === saved.id ? saved : item)) } : current,
      );
    } catch (error) {
      const { message, requestId } = describeError(error);
      toast.show({
        title: `“${tool.name}” was not ${tool.isEnabled ? 'disabled' : 'enabled'}`,
        description: requestId ? `${message} Request ID: ${requestId}` : message,
        tone: 'danger',
      });
    } finally {
      setPending(tool.id, false);
    }
  }

  const filtered = hasFilters(params);
  const openCreate = () => setPanel({ mode: 'create' });

  return (
    <>
      {header(
        <Button variant="primary" onClick={openCreate}>
          New tool
        </Button>,
      )}
      <AiToolListToolbar
        params={params}
        filtered={filtered}
        // Typing a search replaces the history entry instead of adding one per pause.
        onChange={(changes) => updateParams(changes, { replace: 'q' in changes })}
        onClear={() => navigate(clearFilters(params))}
      />
      <AiToolListContent
        list={list}
        filtered={filtered}
        onCreate={openCreate}
        onClearFilters={() => navigate(clearFilters(params))}
        onPageChange={(page) => navigate({ ...params, page })}
      >
        {(tools) => (
          <AiToolTable
            tools={tools}
            pendingIds={pendingIds}
            onOpen={(tool) => setPanel({ mode: 'edit', tool })}
            onToggleEnabled={toggleEnabled}
          />
        )}
      </AiToolListContent>
      <AiToolPanel
        panel={panel}
        onClose={() => setPanel(null)}
        onSaved={() => {
          setPanel(null);
          list.reload();
        }}
      />
    </>
  );
}

function AiToolListContent({ list, filtered, onCreate, onClearFilters, onPageChange, children }) {
  if (list.status === 'loading') {
    return (
      <div className={styles.loading} role="status" aria-busy="true">
        <span className={styles.visuallyHidden}>Loading tools…</span>
        {Array.from({ length: 5 }, (_, index) => (
          <Skeleton key={index} variant="block" height="48px" />
        ))}
      </div>
    );
  }

  if (list.status === 'error') {
    return <ErrorState title="Could not load tools" error={list.error} onRetry={list.reload} />;
  }

  const { data: tools, meta } = list.data;

  if (tools.length > 0) {
    return (
      <>
        {children(tools)}
        <Pagination
          label="Tools pages"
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
        description="There are fewer tools than when this page was opened."
        action={<Button onClick={() => onPageChange(DEFAULT_LIST_PARAMS.page)}>Go to the first page</Button>}
      />
    );
  }

  if (filtered) {
    return (
      <EmptyState
        title="No tools match these filters"
        description="Change or clear the search and filters to see more tools."
        action={<Button onClick={onClearFilters}>Clear filters</Button>}
      />
    );
  }

  return (
    <EmptyState
      title="No tools yet"
      description="Add the editors, assistants and platforms you work with, to keep their details in one place."
      action={
        <Button variant="primary" onClick={onCreate}>
          Add tool
        </Button>
      }
    />
  );
}
