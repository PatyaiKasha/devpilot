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
import { getAiModel, listAiModels, listAiProviders, PROVIDERS_QUERY, updateAiModel } from '../ai-catalog-api.js';
import { clearFilters, DEFAULT_LIST_PARAMS, hasFilters, parseListParams, toRouterQuery } from '../ai-model-list-query.js';

import { AiModelGroups } from './ai-model-groups.js';
import { AiModelListToolbar } from './ai-model-list-toolbar.js';
import { AiModelPanel } from './ai-model-panel.js';
import { AiProviderList } from './ai-provider-list.js';
import { AiProviderPanel } from './ai-provider-panel.js';
import styles from './catalog.module.css';

const PATHNAME = '/models';
const NO_PROVIDERS = Object.freeze([]);

/**
 * The AI Providers and AI Models catalog (contract §8.4, §8.5, MVP plan
 * Epic 6): the providers, the models grouped by provider with their
 * toolbar, the add/edit panels and the preferred-model toggle. Catalog data
 * only: no connection, credentials or live pricing (architecture §6.4).
 *
 * `header(actions)` renders the page header with the New buttons.
 */
export function AiModelCatalog({ header }) {
  const router = useRouter();
  const toast = useToast();
  const params = parseListParams(router.query);
  // Wait for the router: before hydration a static page has no query.
  const key = router.isReady ? JSON.stringify(params) : null;
  const models = useApiResource(key, (signal) => listAiModels(params, { signal }));
  const providerList = useApiResource('providers', (signal) => listAiProviders(PROVIDERS_QUERY, { signal }));
  const providers = providerList.data?.data ?? NO_PROVIDERS;
  const providersById = new Map(providers.map((provider) => [provider.id, provider]));
  const [providerPanel, setProviderPanel] = useState(null);
  const [modelPanel, setModelPanel] = useState(null);
  const [pendingIds, setPendingIds] = useState(() => new Set());
  // A search result links here as `/models?modelId=…` (G-21): open that model.
  useLinkedRecord({
    param: 'modelId',
    load: (modelId, signal) => getAiModel(modelId, { signal }),
    onOpen: (model) => setModelPanel({ mode: 'edit', model }),
    failureTitle: 'The model could not be opened',
  });

  function navigate(next, { replace = false } = {}) {
    const go = replace ? router.replace : router.push;
    go({ pathname: PATHNAME, query: toRouterQuery(next) }, undefined, { shallow: true, scroll: false });
  }

  function setPending(modelId, pending) {
    setPendingIds((current) => {
      const next = new Set(current);
      if (pending) next.add(modelId);
      else next.delete(modelId);
      return next;
    });
  }

  /** Marks or clears the preferred model, then reloads: the server cleared the previous one (contract §7.5). */
  async function togglePreferred(model) {
    setPending(model.id, true);
    try {
      const saved = await updateAiModel(model.id, { isPreferred: !model.isPreferred });
      toast.show({
        title: saved.isPreferred ? 'Preferred model set' : 'Preferred model cleared',
        description: saved.name,
        tone: 'success',
      });
      models.reload();
    } catch (error) {
      const { message, requestId } = describeError(error);
      toast.show({
        title: model.isPreferred ? `“${model.name}” is still preferred` : `“${model.name}” was not made preferred`,
        description: requestId ? `${message} Request ID: ${requestId}` : message,
        tone: 'danger',
      });
    } finally {
      setPending(model.id, false);
    }
  }

  const canAddModel = providers.length > 0;
  const openNewProvider = () => setProviderPanel({ mode: 'create' });
  const openNewModel = () => setModelPanel({ mode: 'create', providerId: params.providerId ?? '' });
  const filtered = hasFilters(params);

  return (
    <>
      {header(
        <>
          <Button onClick={openNewProvider}>New provider</Button>
          {canAddModel ? (
            <Button variant="primary" onClick={openNewModel}>
              New model
            </Button>
          ) : null}
        </>,
      )}

      <section className={styles.section} aria-labelledby="providers-heading">
        <div className={styles.sectionHeader}>
          <h2 id="providers-heading" className={styles.sectionTitle}>
            Providers
          </h2>
          <p className={styles.sectionDescription}>Catalog entries only: DevPilot does not connect to providers.</p>
        </div>
        <ProvidersContent
          list={providerList}
          onCreate={openNewProvider}
          onOpen={(provider) => setProviderPanel({ mode: 'edit', provider })}
        />
      </section>

      <section className={styles.section} aria-labelledby="models-heading">
        <div className={styles.sectionHeader}>
          <h2 id="models-heading" className={styles.sectionTitle}>
            Models
          </h2>
          <p className={styles.sectionDescription}>
            Prices and limits are the values you record, not live data. An empty value shows as unknown.
          </p>
        </div>
        <AiModelListToolbar
          params={params}
          providers={providers}
          filtered={filtered}
          // Typing a search replaces the history entry instead of adding one per pause.
          onChange={(changes) =>
            navigate({ ...params, page: DEFAULT_LIST_PARAMS.page, ...changes }, { replace: 'q' in changes })
          }
          onClear={() => navigate(clearFilters(params))}
        />
        <ModelsContent
          list={models}
          filtered={filtered}
          canAddModel={canAddModel}
          providersLoaded={providerList.status === 'success'}
          onCreate={openNewModel}
          onClearFilters={() => navigate(clearFilters(params))}
          onPageChange={(page) => navigate({ ...params, page })}
        >
          {(items) => (
            <AiModelGroups
              models={items}
              providersById={providersById}
              pendingIds={pendingIds}
              onOpen={(model) => setModelPanel({ mode: 'edit', model })}
              onTogglePreferred={togglePreferred}
            />
          )}
        </ModelsContent>
      </section>

      <AiProviderPanel
        panel={providerPanel}
        onClose={() => setProviderPanel(null)}
        onSaved={() => {
          setProviderPanel(null);
          providerList.reload();
        }}
      />
      <AiModelPanel
        panel={modelPanel}
        providers={providers}
        onClose={() => setModelPanel(null)}
        onSaved={() => {
          setModelPanel(null);
          models.reload();
        }}
      />
    </>
  );
}

function Loading({ label }) {
  return (
    <div className={styles.loading} role="status" aria-busy="true">
      <span className={styles.visuallyHidden}>{label}</span>
      {Array.from({ length: 3 }, (_, index) => (
        <Skeleton key={index} variant="block" height="44px" />
      ))}
    </div>
  );
}

function ProvidersContent({ list, onCreate, onOpen }) {
  if (list.status === 'loading') return <Loading label="Loading providers…" />;
  if (list.status === 'error') {
    return <ErrorState title="Could not load providers" headingLevel={3} error={list.error} onRetry={list.reload} />;
  }
  const { data: providers, meta } = list.data;
  if (providers.length === 0) {
    return (
      <EmptyState
        headingLevel={3}
        title="No providers yet"
        description="Add the companies or services whose models you use. Each model belongs to a provider."
        action={<Button onClick={onCreate}>Add provider</Button>}
      />
    );
  }
  return (
    <>
      <AiProviderList providers={providers} onOpen={onOpen} />
      {meta.totalItems > providers.length ? (
        <p className={styles.sectionDescription}>
          Showing the first {providers.length} of {meta.totalItems} providers, by name.
        </p>
      ) : null}
    </>
  );
}

function ModelsContent({ list, filtered, canAddModel, providersLoaded, onCreate, onClearFilters, onPageChange, children }) {
  if (list.status === 'loading') return <Loading label="Loading models…" />;
  if (list.status === 'error') {
    return <ErrorState title="Could not load models" headingLevel={3} error={list.error} onRetry={list.reload} />;
  }

  const { data: models, meta } = list.data;

  if (models.length > 0) {
    return (
      <>
        {children(models)}
        <Pagination
          label="Models pages"
          page={meta.page}
          totalPages={meta.totalPages}
          totalItems={meta.totalItems}
          onPageChange={onPageChange}
        />
      </>
    );
  }

  if (meta.totalItems > 0) {
    return (
      <EmptyState
        headingLevel={3}
        title="This page is empty"
        description="There are fewer models than when this page was opened."
        action={<Button onClick={() => onPageChange(DEFAULT_LIST_PARAMS.page)}>Go to the first page</Button>}
      />
    );
  }

  if (filtered) {
    return (
      <EmptyState
        headingLevel={3}
        title="No models match these filters"
        description="Change or clear the search and filters to see more models."
        action={<Button onClick={onClearFilters}>Clear filters</Button>}
      />
    );
  }

  if (!canAddModel) {
    return (
      <EmptyState
        headingLevel={3}
        title="No models yet"
        description={providersLoaded ? 'Add a provider first: every model belongs to one.' : 'Models appear here once added.'}
      />
    );
  }

  return (
    <EmptyState
      headingLevel={3}
      title="No models yet"
      description="Add the models you work with, with the context window and prices you know."
      action={
        <Button variant="primary" onClick={onCreate}>
          Add model
        </Button>
      }
    />
  );
}
