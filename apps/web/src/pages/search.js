import Head from 'next/head';

import { PageHeader } from '../components/page-header/page-header.js';
import { SearchResults } from '../features/search/components/search-results.js';

export default function SearchPage() {
  return (
    <>
      <Head>
        <title>Search · DevPilot</title>
      </Head>
      <PageHeader title="Search" description="Find projects, tasks, knowledge documents, AI tools, AI models and agent profiles." />
      <SearchResults />
    </>
  );
}
