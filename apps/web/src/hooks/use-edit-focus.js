import { useEffect, useRef } from 'react';

/**
 * Keyboard focus for a page that swaps its content for an edit form in place:
 * the button that starts editing is gone while the form is shown, and the
 * form is gone afterwards, so without this the focus would be lost.
 *
 * Returns `{ formContainerRef, editButtonRef }`. When `editing` turns true,
 * the first field inside the container gets the focus; when it turns false,
 * the Edit button does (if it is still there). Nothing moves on page load.
 */
export function useEditFocus(editing) {
  const formContainerRef = useRef(null);
  const editButtonRef = useRef(null);
  const wasEditing = useRef(editing);

  useEffect(() => {
    if (wasEditing.current === editing) return;
    wasEditing.current = editing;
    const target = editing
      ? formContainerRef.current?.querySelector('input, select, textarea')
      : editButtonRef.current;
    target?.focus();
  }, [editing]);

  return { formContainerRef, editButtonRef };
}
