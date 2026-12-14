import Head from 'next/head';

import { EmptyState } from '../components/empty-state/empty-state.js';
import { PageHeader } from '../components/page-header/page-header.js';

/**
 * An MVP route whose feature is not built yet: the page title and an empty
 * state that says what the page will hold. No actions: a button that does
 * nothing would present a missing feature as working.
 */
export function PlaceholderPage({ title, description, emptyTitle, emptyDescription }) {
  return (
    <>
      <Head>
        <title>{`${title} · DevPilot`}</title>
      </Head>
      <PageHeader title={title} description={description} />
      <EmptyState title={emptyTitle} description={emptyDescription} />
    </>
  );
}
