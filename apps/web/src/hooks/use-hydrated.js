import { useSyncExternalStore } from 'react';

const subscribe = () => () => {};

/**
 * False in the prerendered HTML and while React hydrates it, true from then
 * on. For content that depends on the router: on a static page without a
 * query `router.isReady` is already true in the first client render, but was
 * false when the page was prerendered, so rendering by it alone does not
 * match the HTML (React error 418).
 */
export function useHydrated() {
  return useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
}
