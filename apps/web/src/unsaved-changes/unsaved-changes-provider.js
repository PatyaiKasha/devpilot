import { useRouter } from 'next/router';
import { createContext, use, useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';

import { ConfirmationDialog } from '../components/dialog/confirmation-dialog.js';

// Without a provider (a form rendered alone in a test) nothing is guarded.
const UnsavedChangesContext = createContext({
  register: () => () => {},
  confirmLeave: (action) => action(),
});

/** Thrown from `routeChangeStart`, the only way to stop a Pages Router navigation. */
const NAVIGATION_STOPPED = new Error('Navigation stopped: the form has unsaved changes');

/** Position of the current history entry, or null where the browser has no Navigation API. */
const historyIndex = () => window.navigation?.currentEntry?.index ?? null;

function warnBeforeUnload(event) {
  event.preventDefault();
}

/**
 * Keeps typed input from being dropped silently. A form reports its unsaved
 * changes with `useUnsavedChanges(changed)`; while there are any,
 *
 * - links, `router.push`/`replace` and the Back and Forward buttons ask first;
 * - a reload or closing the tab shows the browser's own warning;
 * - code that closes a form itself (a panel, Cancel) asks through
 *   `useConfirmLeave()`.
 */
export function UnsavedChangesProvider({ children }) {
  const router = useRouter();
  const forms = useRef(new Set());
  const formIndex = useRef(null);
  // What to do once the user agrees to discard; null while nothing is asked.
  const [leave, setLeave] = useState(null);

  const guard = useMemo(() => {
    function release() {
      forms.current.clear();
      window.removeEventListener('beforeunload', warnBeforeUnload);
    }
    return {
      release,
      register() {
        const form = {};
        forms.current.add(form);
        formIndex.current = historyIndex();
        window.addEventListener('beforeunload', warnBeforeUnload);
        return () => {
          forms.current.delete(form);
          if (forms.current.size === 0) release();
        };
      },
      confirmLeave(action) {
        if (forms.current.size === 0) action();
        else setLeave(() => action);
      },
    };
  }, []);

  const handleRouteChange = useEffectEvent((url) => {
    if (forms.current.size === 0) return;
    guard.confirmLeave(() => router.push(url));
    throw NAVIGATION_STOPPED;
  });

  // Back or Forward: the browser has already moved, so return to the form's
  // entry first and repeat the move if the user agrees.
  const handlePopState = useEffectEvent((state) => {
    if (forms.current.size === 0) return true;
    const index = historyIndex();
    const returned = index === null ? state.as === router.asPath : index === formIndex.current;
    if (returned) return false;
    // Without the Navigation API the direction is unknown: Back is the likely one.
    const delta = index === null ? -1 : index - formIndex.current;
    window.history.go(-delta);
    guard.confirmLeave(() => window.history.go(delta));
    return false;
  });

  const { events } = router;
  useEffect(() => {
    const onRouteChange = (url) => handleRouteChange(url);
    // Callers of router.push do not wait for it: a stopped navigation is not an error.
    const onRejection = (event) => {
      if (event.reason === NAVIGATION_STOPPED) event.preventDefault();
    };
    events.on('routeChangeStart', onRouteChange);
    window.addEventListener('unhandledrejection', onRejection);
    return () => {
      events.off('routeChangeStart', onRouteChange);
      window.removeEventListener('unhandledrejection', onRejection);
    };
  }, [events]);

  useEffect(() => {
    router.beforePopState((state) => handlePopState(state));
  }, [router]);

  function discard() {
    guard.release();
    // The question closes first: while it is open the page behind is inert, and
    // the closing panel could not give the focus back to its button.
    flushSync(() => setLeave(null));
    leave();
  }

  return (
    <UnsavedChangesContext value={guard}>
      {children}
      <ConfirmationDialog
        open={leave !== null}
        title="Discard changes?"
        description="What you entered has not been saved."
        confirmLabel="Discard changes"
        cancelLabel="Keep editing"
        tone="danger"
        onConfirm={discard}
        onCancel={() => setLeave(null)}
      />
    </UnsavedChangesContext>
  );
}

/** Reports that the calling form has unsaved changes, for as long as `changed` is true. */
export function useUnsavedChanges(changed) {
  const { register } = use(UnsavedChangesContext);
  useEffect(() => (changed ? register() : undefined), [changed, register]);
}

/** Returns `confirmLeave(action)`: runs `action` now, or after the user agrees to discard unsaved changes. */
export function useConfirmLeave() {
  return use(UnsavedChangesContext).confirmLeave;
}
