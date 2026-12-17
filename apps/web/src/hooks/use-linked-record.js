import { useRouter } from 'next/router';
import { useEffect, useEffectEvent } from 'react';

import { describeError } from '../api/index.js';
import { useToast } from '../components/toast/toast-provider.js';

/**
 * Opens the record a link names in the page query, for list pages whose
 * records have no page of their own (G-21: `/tasks?taskId=…`,
 * `/tools?toolId=…`, `/models?modelId=…`, the search result addresses).
 *
 * When `router.query[param]` is set, `load(id, signal)` fetches the record
 * and `onOpen(record)` shows it (an edit panel). Either way the parameter is
 * then removed from the URL (other parameters are kept), so closing the panel
 * or reloading the list does not open it again. A failure shows a toast
 * titled `failureTitle`.
 */
export function useLinkedRecord({ param, load, onOpen, failureTitle }) {
  const router = useRouter();
  const toast = useToast();
  const value = router.isReady ? router.query[param] : undefined;
  const id = typeof value === 'string' && value !== '' ? value : null;

  const open = useEffectEvent(async (recordId, signal) => {
    try {
      const record = await load(recordId, signal);
      if (!signal.aborted) onOpen(record);
    } catch (error) {
      if (signal.aborted) return;
      const { message, requestId } = describeError(error);
      toast.show({
        title: failureTitle,
        description: requestId ? `${message} Request ID: ${requestId}` : message,
        tone: 'danger',
      });
    }
    if (signal.aborted) return;
    const query = { ...router.query };
    delete query[param];
    router.replace({ pathname: router.pathname, query }, undefined, { shallow: true, scroll: false });
  });

  useEffect(() => {
    if (id === null) return undefined;
    const controller = new AbortController();
    open(id, controller.signal);
    return () => controller.abort();
  }, [id]);
}
