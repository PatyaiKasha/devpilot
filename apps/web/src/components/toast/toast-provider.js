import { createContext, use, useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { IconButton } from '../button/icon-button.js';
import { classNames } from '../class-names.js';
import { CloseIcon } from '../icons/close-icon.js';

import styles from './toast.module.css';

const ToastContext = createContext(null);

/** Toasts auto-dismiss after this many ms; `danger` toasts stay until dismissed. */
export const DEFAULT_TOAST_DURATION = 5000;
const MAX_TOASTS = 5;

/**
 * Holds the toasts and renders them in a polite live region, bottom right.
 * Mount it once, in `pages/_app.js`; show toasts with `useToast()`.
 */
export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const lastId = useRef(0);

  const dismiss = useCallback((id) => {
    setToasts((current) => current.filter((toast) => toast.id !== id));
  }, []);

  const show = useCallback(({ title, description, tone = 'neutral', duration, dismissLabel = 'Dismiss' }) => {
    lastId.current += 1;
    const toast = {
      id: lastId.current,
      title,
      description,
      tone,
      dismissLabel,
      duration: duration === undefined ? (tone === 'danger' ? null : DEFAULT_TOAST_DURATION) : duration,
    };
    setToasts((current) => [...current, toast].slice(-MAX_TOASTS));
    return toast.id;
  }, []);

  const value = useMemo(() => ({ show, dismiss }), [show, dismiss]);

  return (
    <ToastContext value={value}>
      {children}
      <section className={styles.viewport} aria-label="Notifications">
        <ol className={styles.list} role="list" aria-live="polite">
          {toasts.map((toast) => (
            <ToastItem key={toast.id} toast={toast} onDismiss={dismiss} />
          ))}
        </ol>
      </section>
    </ToastContext>
  );
}

/**
 * `const { show, dismiss } = useToast()`.
 * `show({ title, description?, tone?, duration? })` returns the toast id.
 * `tone` is `neutral`, `success`, `warning`, `danger` or `info`; `danger`
 * toasts are announced assertively and stay until dismissed. `duration: null`
 * keeps any toast until dismissed.
 */
export function useToast() {
  const context = use(ToastContext);
  if (!context) throw new Error('useToast must be used inside <ToastProvider>');
  return context;
}

function ToastItem({ toast, onDismiss }) {
  const [paused, setPaused] = useState(false);
  const { id, duration } = toast;

  // The timer pauses while the pointer or keyboard focus is on the toast,
  // so it never disappears while being read or acted on.
  useEffect(() => {
    if (duration === null || paused) return undefined;
    const timer = setTimeout(() => onDismiss(id), duration);
    return () => clearTimeout(timer);
  }, [id, duration, paused, onDismiss]);

  return (
    <li
      className={classNames(styles.toast, styles[toast.tone])}
      role={toast.tone === 'danger' ? 'alert' : 'status'}
      onPointerEnter={() => setPaused(true)}
      onPointerLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
    >
      <span className={styles.marker} aria-hidden="true" />
      <div className={styles.content}>
        <p className={styles.title}>{toast.title}</p>
        {toast.description ? <p className={styles.description}>{toast.description}</p> : null}
      </div>
      <IconButton label={toast.dismissLabel} size="sm" onClick={() => onDismiss(id)}>
        <CloseIcon />
      </IconButton>
    </li>
  );
}
