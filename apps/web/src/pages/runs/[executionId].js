import { useRouter } from 'next/router';

import { RunDetails, RunLoadState } from '../../features/runs/components/run-details.js';

/** The page of one run (contract §8.10). */
export default function RunPage() {
  const router = useRouter();
  const { executionId } = router.query;
  if (!router.isReady || typeof executionId !== 'string' || executionId === '') return <RunLoadState status="loading" />;
  return <RunDetails key={executionId} runId={executionId} />;
}
