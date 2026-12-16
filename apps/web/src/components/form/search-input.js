import { MAX_QUERY_TEXT_LENGTH } from '@devpilot/contracts';
import { useEffect, useEffectEvent, useState } from 'react';

import { Input } from './input.js';

export const SEARCH_DEBOUNCE_MS = 300;

const normalize = (text) => text.trim() || undefined;

/**
 * A list search box (`role="search"` form). `value` is the applied search
 * (undefined when none); `onSearch(q)` gets the trimmed text, or undefined
 * when empty, `SEARCH_DEBOUNCE_MS` after the last keystroke or at once on
 * Enter, and only when it differs from `value`.
 */
export function SearchInput({ label, placeholder, value, onSearch, className }) {
  const [text, setText] = useState(value ?? '');
  const [syncedValue, setSyncedValue] = useState(value);

  // The value changed from outside (back button, "Clear filters"): show it,
  // unless it is what the user is typing, trimmed.
  if (value !== syncedValue) {
    setSyncedValue(value);
    if (normalize(text) !== value) setText(value ?? '');
  }

  function search(next) {
    if (normalize(next) !== value) onSearch(normalize(next));
  }

  const searchAfterTyping = useEffectEvent(search);

  useEffect(() => {
    const timer = setTimeout(() => searchAfterTyping(text), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [text]);

  function handleSubmit(event) {
    event.preventDefault();
    search(text);
  }

  return (
    <form role="search" className={className} onSubmit={handleSubmit}>
      <Input
        label={label}
        type="search"
        placeholder={placeholder}
        value={text}
        maxLength={MAX_QUERY_TEXT_LENGTH}
        onChange={(event) => setText(event.target.value)}
      />
    </form>
  );
}
