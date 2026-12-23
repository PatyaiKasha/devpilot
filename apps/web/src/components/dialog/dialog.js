import { useEffect, useEffectEvent, useId, useRef } from 'react';

import { IconButton } from '../button/icon-button.js';
import { classNames } from '../class-names.js';
import { CloseIcon } from '../icons/close-icon.js';

import styles from './dialog.module.css';

const FOCUSABLE = 'button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])';

/** Open dialogs, the topmost last: Escape is for that one only. */
const openDialogs = [];

/**
 * A modal dialog on the native <dialog> element: the browser traps focus,
 * and makes the page inert.
 *
 * - Controlled: `open` shows it; Escape, the close button and a click on the
 *   backdrop call `onClose`. Set `dismissible={false}` to ignore them while
 *   an action is pending.
 * - Focus: on open, the element marked `data-autofocus`, else the first
 *   focusable element in the body or footer, else the close button; on close,
 *   the element that had focus before.
 * - `title` names the dialog (`aria-labelledby`), `description` describes it.
 * - `placement="side"` shows it as a full-height panel on the right (a
 *   detail or edit panel); the default is centered. `size` sets its width.
 */
export function Dialog({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  size = 'md',
  placement = 'center',
  dismissible = true,
  closeLabel = 'Close',
  className,
}) {
  const dialogRef = useRef(null);
  const pointerDownOnBackdrop = useRef(false);
  const titleId = useId();
  const descriptionId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!open || !dialog) return undefined;

    const previouslyFocused = document.activeElement;
    if (!dialog.open) dialog.showModal();
    const target =
      dialog.querySelector('[data-autofocus]') ??
      dialog.querySelector(`[data-dialog-content] :is(${FOCUSABLE})`) ??
      dialog.querySelector(FOCUSABLE);
    target?.focus();

    return () => {
      if (dialog.open) dialog.close();
      if (previouslyFocused instanceof HTMLElement && previouslyFocused.isConnected) previouslyFocused.focus();
    };
  }, [open]);

  function requestClose() {
    if (dismissible) onClose?.();
  }

  // Escape is handled here and not left to the browser: after a second Escape
  // with no other input in between, Chrome closes modal dialogs without a
  // `cancel` event, so the parent could neither refuse nor notice.
  const handleEscape = useEffectEvent((event) => {
    if (event.key !== 'Escape' || event.isComposing || event.defaultPrevented) return;
    if (openDialogs.at(-1) !== dialogRef.current) return;
    event.preventDefault();
    requestClose();
  });

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!open || !dialog) return undefined;
    const onKeyDown = (event) => handleEscape(event);
    openDialogs.push(dialog);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      openDialogs.splice(openDialogs.indexOf(dialog), 1);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  function handleCancel(event) {
    // Keep the dialog controlled: the parent decides whether it closes.
    event.preventDefault();
    requestClose();
  }

  // The dialog box fills the <dialog> element, so a press that starts and
  // ends on the element itself is a press on the backdrop.
  function handlePointerDown(event) {
    pointerDownOnBackdrop.current = event.target === event.currentTarget;
  }

  function handleClick(event) {
    if (pointerDownOnBackdrop.current && event.target === event.currentTarget) requestClose();
    pointerDownOnBackdrop.current = false;
  }

  return (
    <dialog
      ref={dialogRef}
      className={classNames(styles.dialog, styles[size], placement === 'side' && styles.side, className)}
      aria-labelledby={titleId}
      aria-describedby={description ? descriptionId : undefined}
      onCancel={handleCancel}
      onPointerDown={handlePointerDown}
      onClick={handleClick}
    >
      {open ? (
        <div className={styles.box}>
          <header className={styles.header}>
            <h2 id={titleId} className={styles.title}>
              {title}
            </h2>
            <IconButton label={closeLabel} size="sm" onClick={requestClose} disabled={!dismissible}>
              <CloseIcon />
            </IconButton>
          </header>
          {description ? (
            <p id={descriptionId} className={styles.description}>
              {description}
            </p>
          ) : null}
          {children ? <div className={styles.body} data-dialog-content>{children}</div> : null}
          {footer ? <footer className={styles.footer} data-dialog-content>{footer}</footer> : null}
        </div>
      ) : null}
    </dialog>
  );
}
