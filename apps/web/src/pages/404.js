import Head from 'next/head';
import Link from 'next/link';

import { EmptyState } from '../components/empty-state/empty-state.js';
import { PageHeader } from '../components/page-header/page-header.js';

export default function NotFoundPage() {
  return (
    <>
      <Head>
        <title>Page not found · DevPilot</title>
      </Head>
      <PageHeader title="Page not found" />
      <EmptyState
        title="This page does not exist"
        description="Check the address, or use the sidebar to find what you need."
        action={<Link href="/">Go to Overview</Link>}
      />
    </>
  );
}
