import Link from 'next/link';
import { useRouter } from 'next/router';

import { SEARCH_LIMITS } from '@devpilot/contracts';

import { Button } from '../../../components/button/button.js';
import { EmptyState } from '../../../components/empty-state/empty-state.js';
import { ErrorState } from '../../../components/error-state/error-state.js';
import { SearchInput } from '../../../components/form/search-input.js';
import { Select } from '../../../components/form/select.js';
import { Pagination } from '../../../components/pagination/pagination.js';
import { Skeleton } from '../../../components/skeleton/skeleton.js';
import { useApiResource } from '../../../hooks/use-api-resource.js';
import { useHydrated } from '../../../hooks/use-hydrated.js';
import { searchRecords } from '../search-api.js';
import { groupSearchResults, isSearchable, SEARCH_TYPE_OPTIONS } from '../search-display.js';
import { parseSearchPageParams, toSearchPageQuery } from '../search-page-query.js';

import styles from './search-results.module.css';

const PATHNAME = '/search';

/**
 * The search page (contract §8.9, MVP plan Epic 9): the search box, a type
 * filter and every result, grouped by type, page by page. The state is the
 * page URL (`/search?q=…&type=…&page=…`).
 */
export function SearchResults() {
  const router = useRouter();
  const hydrated = useHydrated();
  const params = parseSearchPageParams(router.query);
  const searchable = isSearchable(params.q);
  // Wait for the router: before hydration a static page has no query.
  const key = router.isReady && searchable ? JSON.stringify(params) : null;
  const search = useApiResource(key, (signal) =>
    searchRecords({ q: params.q, types: params.type ? [params.type] : undefined, page: params.page }, { signal }),
  );

  function navigate(next, { replace = false } = {}) {
    const go = replace ? router.replace : router.push;
    go({ pathname: PATHNAME, query: toSearchPageQuery(next) }, undefined, { shallow: true, scroll: false });
  }

  return (
    <>
      <div className={styles.toolbar}>
        <SearchInput
          label="Search"
          placeholder="Projects, tasks, documents, tools, models, agent profiles"
          className={styles.search}
          value={params.q || undefined}
          // Typing a search replaces the history entry instead of adding one per pause.
          onSearch={(q) => navigate({ ...params, q: q ?? '', page: 1 }, { replace: true })}
        />
        <Select
          label="Type"
          className={styles.filter}
          placeholder="All types"
          options={SEARCH_TYPE_OPTIONS}
          value={params.type ?? ''}
          onChange={(event) => navigate({ ...params, type: event.target.value || undefined, page: 1 })}
        />
      </div>
      {hydrated && router.isReady ? (
        <SearchContent
          params={params}
          searchable={searchable}
          search={search}
          onAllTypes={() => navigate({ ...params, type: undefined, page: 1 })}
          onPageChange={(page) => navigate({ ...params, page })}
        />
      ) : null}
    </>
  );
}

function SearchContent({ params, searchable, search, onAllTypes, onPageChange }) {
  if (!searchable) {
    return (
      <EmptyState
        title="Search your workspace"
        description={`Type at least ${SEARCH_LIMITS.Q_MIN} characters to search projects, tasks, knowledge documents, AI tools, AI models and agent profiles. Archived records are not searched.`}
      />
    );
  }

  if (search.status === 'loading') {
    return (
      <div className={styles.loading} role="status" aria-busy="true">
        <span className={styles.visuallyHidden}>Searching…</span>
        {Array.from({ length: 4 }, (_, index) => (
          <Skeleton key={index} variant="block" height="52px" />
        ))}
      </div>
    );
  }

  if (search.status === 'error') {
    return <ErrorState title="Search failed" error={search.error} onRetry={search.reload} />;
  }

  const { data: results, meta } = search.data;

  if (results.length === 0) {
    if (meta.totalItems > 0) {
      return (
        <EmptyState
          title="This page is empty"
          description="There are fewer results than when this page was opened."
          action={<Button onClick={() => onPageChange(1)}>Go to the first page</Button>}
        />
      );
    }
    return (
      <EmptyState
        title={`Nothing matches “${params.q}”`}
        description="Search matches whole words and the beginnings of words. Archived records are not searched."
        action={params.type ? <Button onClick={onAllTypes}>Search all types</Button> : null}
      />
    );
  }

  return (
    <>
      <p className={styles.summary} role="status">
        {meta.totalItems} {meta.totalItems === 1 ? 'result' : 'results'} for “{params.q}”
      </p>
      {groupSearchResults(results).map((group) => (
        <section key={group.type} className={styles.group} aria-labelledby={`search-group-${group.type}`}>
          <h2 id={`search-group-${group.type}`} className={styles.groupTitle}>
            {group.label}
          </h2>
          <ul role="list" className={styles.results}>
            {group.results.map((result) => (
              <li key={result.id} className={styles.result}>
                <Link href={result.url} className={styles.resultTitle}>
                  {result.title}
                </Link>
                {result.excerpt ? <p className={styles.excerpt}>{result.excerpt}</p> : null}
              </li>
            ))}
          </ul>
        </section>
      ))}
      <Pagination
        label="Search result pages"
        page={meta.page}
        totalPages={meta.totalPages}
        totalItems={meta.totalItems}
        onPageChange={onPageChange}
      />
    </>
  );
}
