import Link from 'next/link';
import { useRouter } from 'next/router';
import { useEffect, useEffectEvent, useId, useState } from 'react';

import { SEARCH_LIMITS } from '@devpilot/contracts';

import { Dialog } from '../../../components/dialog/dialog.js';
import { ErrorState } from '../../../components/error-state/error-state.js';
import { SEARCH_DEBOUNCE_MS } from '../../../components/form/search-input.js';
import { useApiResource } from '../../../hooks/use-api-resource.js';
import { searchRecords } from '../search-api.js';
import { groupSearchResults, isSearchable } from '../search-display.js';
import { searchPageHref } from '../search-page-query.js';

import styles from './global-search.module.css';

/** Results shown in the quick search; the search page shows every result. */
export const QUICK_SEARCH_PAGE_SIZE = 20;

/** Whether a key press happened in a field that takes text, where `/` is typed, not a shortcut. */
function isEditable(target) {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName);
}

/** Ctrl+K / Cmd+K anywhere, or `/` outside a text field, opens the search. */
export function isSearchShortcut(event) {
  if (event.defaultPrevented || event.altKey) return false;
  if ((event.ctrlKey || event.metaKey) && !event.shiftKey && event.key.toLowerCase() === 'k') return true;
  return event.key === '/' && !event.ctrlKey && !event.metaKey && !isEditable(event.target);
}

/**
 * The option after an arrow key: `step` 1 (down) or -1 (up), wrapping around.
 * From no option (-1), down goes to the first and up to the last.
 */
export function nextActiveIndex(current, step, count) {
  if (count === 0) return -1;
  if (current < 0 || current >= count) return step > 0 ? 0 : count - 1;
  return (current + step + count) % count;
}

/**
 * The global search in the Topbar (ROADMAP S7, MVP plan Epic 9): a button
 * that opens a search dialog, also with Ctrl+K / Cmd+K or `/`. Escape closes
 * it. Results come from `GET /search`, grouped by type; the arrow keys move
 * through them, Enter opens one, and "See all results" opens the search page.
 */
export function GlobalSearch() {
  const [open, setOpen] = useState(false);

  const onKeyDown = useEffectEvent((event) => {
    if (open || !isSearchShortcut(event)) return;
    // Another modal (an edit panel, a confirmation) keeps the focus.
    if (document.querySelector('dialog[open]')) return;
    event.preventDefault();
    setOpen(true);
  });

  useEffect(() => {
    const listener = (event) => onKeyDown(event);
    document.addEventListener('keydown', listener);
    return () => document.removeEventListener('keydown', listener);
  }, []);

  return (
    <>
      <button
        type="button"
        className={styles.trigger}
        aria-haspopup="dialog"
        aria-keyshortcuts="Control+K Meta+K /"
        onClick={() => setOpen(true)}
      >
        <SearchGlyph />
        <span className={styles.triggerLabel}>Search</span>
        <kbd className={styles.shortcut} aria-hidden="true">
          Ctrl K
        </kbd>
      </button>
      <Dialog open={open} onClose={() => setOpen(false)} title="Search" size="lg" className={styles.dialog}>
        <QuickSearch onDone={() => setOpen(false)} />
      </Dialog>
    </>
  );
}

/** The dialog content: mounted while the dialog is open, so each opening starts empty. */
function QuickSearch({ onDone }) {
  const router = useRouter();
  const listboxId = useId();
  const [text, setText] = useState('');
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(-1);

  useEffect(() => {
    const timer = setTimeout(() => setQuery(text.trim()), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [text]);

  const searchable = isSearchable(query);
  const search = useApiResource(searchable ? query : null, (signal) =>
    searchRecords({ q: query, page: 1, pageSize: QUICK_SEARCH_PAGE_SIZE }, { signal }),
  );
  const groups = searchable && search.status === 'success' ? groupSearchResults(search.data.data) : [];
  const options = groups.flatMap((group) => group.results);
  const optionId = (index) => `${listboxId}-option-${index}`;

  function open(url) {
    onDone();
    router.push(url);
  }

  function openAll() {
    open(searchPageHref(text));
  }

  function handleKeyDown(event) {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (options.length === 0) return;
      event.preventDefault();
      setActive((current) => nextActiveIndex(current, event.key === 'ArrowDown' ? 1 : -1, options.length));
    } else if (event.key === 'Enter') {
      event.preventDefault();
      if (options[active]) open(options[active].url);
      else if (isSearchable(text)) openAll();
    }
  }

  return (
    <div className={styles.quickSearch}>
      <label htmlFor={`${listboxId}-input`} className={styles.visuallyHidden}>
        Search projects, tasks, documents, tools, models and agent profiles
      </label>
      <input
        id={`${listboxId}-input`}
        type="search"
        className={styles.input}
        placeholder="Search everything…"
        maxLength={SEARCH_LIMITS.Q_MAX}
        autoComplete="off"
        data-autofocus
        role="combobox"
        aria-expanded={options.length > 0}
        aria-controls={listboxId}
        aria-autocomplete="list"
        aria-activedescendant={options[active] ? optionId(active) : undefined}
        value={text}
        onChange={(event) => {
          setText(event.target.value);
          setActive(-1);
        }}
        onKeyDown={handleKeyDown}
      />

      <QuickSearchStatus text={text} query={query} search={search} count={options.length} />

      <div id={listboxId} role="listbox" aria-label="Search results" className={styles.listbox}>
        {groups.map((group) => (
          <div key={group.type} role="group" aria-labelledby={`${listboxId}-${group.type}`} className={styles.group}>
            <div id={`${listboxId}-${group.type}`} role="presentation" className={styles.groupLabel}>
              {group.label}
            </div>
            {group.results.map((result) => {
              const index = options.indexOf(result);
              return (
                <div
                  key={`${result.type}:${result.id}`}
                  id={optionId(index)}
                  role="option"
                  aria-selected={index === active}
                  className={styles.option}
                  // Keep the focus in the input while choosing with the mouse.
                  onMouseDown={(event) => event.preventDefault()}
                  onMouseMove={() => setActive(index)}
                  onClick={() => open(result.url)}
                >
                  <span className={styles.optionTitle}>{result.title}</span>
                  {result.excerpt ? <span className={styles.optionExcerpt}>{result.excerpt}</span> : null}
                </div>
              );
            })}
          </div>
        ))}
      </div>

      {isSearchable(text) ? (
        <Link href={searchPageHref(text)} className={styles.allResults} onClick={onDone}>
          See all results for “{text.trim()}”
        </Link>
      ) : null}
    </div>
  );
}

function QuickSearchStatus({ text, query, search, count }) {
  if (!isSearchable(text)) {
    return (
      <p className={styles.hint} role="status">
        Type at least {SEARCH_LIMITS.Q_MIN} characters to search.
      </p>
    );
  }
  if (query !== text.trim() || search.status === 'loading') {
    return (
      <p className={styles.hint} role="status" aria-busy="true">
        Searching…
      </p>
    );
  }
  if (search.status === 'error') {
    return <ErrorState title="Search failed" headingLevel={3} error={search.error} onRetry={search.reload} />;
  }
  const { totalItems } = search.data.meta;
  return (
    <p className={styles.hint} role="status">
      {count === 0
        ? `Nothing matches “${query}”.`
        : totalItems > count
          ? `Showing ${count} of ${totalItems} results.`
          : `${count} ${count === 1 ? 'result' : 'results'}.`}
    </p>
  );
}

function SearchGlyph() {
  return (
    <svg className={styles.glyph} viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" focusable="false">
      <circle cx="7" cy="7" r="4.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
      <path d="m10.5 10.5 3 3" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}
