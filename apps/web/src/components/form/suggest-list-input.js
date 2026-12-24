import { useEffect, useEffectEvent, useId, useRef, useState } from 'react';

import { CloseIcon } from '../icons/close-icon.js';
import { nextActiveIndex } from '../list-navigation.js';

import { Field } from './field.js';
import styles from './form.module.css';
import { addNames, splitNames, suggestionsFor } from './list-text.js';

// The list can open below the visible part of a panel that scrolls.
const scrollIntoView = (element) => element?.scrollIntoView({ block: 'nearest' });

/**
 * A labelled input for a list of names: each is a chip with a remove button,
 * followed by a text input that suggests names. Any other name can be typed.
 *
 * `value` is the whole list as comma-separated text and `onValueChange(text)`
 * gets the next one. Text that is not a chip yet is part of it, so a form
 * never loses what was typed. `suggestions` are the names to offer, best first.
 *
 * The first match is highlighted: Enter or a click takes it, the arrow keys
 * move, Escape closes the list. Otherwise a comma, Enter or leaving the field
 * makes a chip of the text; a name that is already there is not added again.
 * Backspace in the empty input removes the last chip, and Enter submits the
 * form. Other props go to the <input>.
 */
export function SuggestListInput({
  id,
  label,
  hint,
  error,
  required,
  className,
  suggestions,
  value,
  onValueChange,
  disabled,
  onFocus,
  ...props
}) {
  const listboxId = useId();
  const inputRef = useRef(null);
  const [draft, setDraft] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [left, setLeft] = useState(false);

  // The form is being saved: everything in it is a chip now.
  if (disabled && draft !== '') setDraft('');

  // The text being typed is the last name of `value`.
  const names = splitNames(value);
  const chips = draft.trim() === '' ? names : names.slice(0, -1);

  const options = open && !disabled ? suggestionsFor(draft, suggestions, chips) : [];
  const expanded = options.length > 0;
  const activeIndex = Math.min(active, options.length - 1);
  const optionId = (index) => `${listboxId}-option-${index}`;

  function update(nextChips, nextDraft) {
    setDraft(nextDraft);
    setActive(0);
    const nextValue = splitNames([...nextChips, nextDraft].join(',')).join(', ');
    if (nextValue !== value) onValueChange(nextValue);
  }

  function add(text) {
    setOpen(false);
    update(addNames(chips, splitNames(text)), '');
  }

  function remove(index) {
    update(chips.toSpliced(index, 1), draft);
    inputRef.current.focus();
  }

  // A chip is wider than its text and can move what is below the field. When
  // a press outside takes the focus, wait until it ends, so that the button
  // under the pointer stays there and gets its click.
  const addAfterLeaving = useEffectEvent(() => {
    setLeft(false);
    if (draft !== '') add(draft);
  });
  useEffect(() => {
    if (!left) return undefined;
    let timer;
    const handlePointerUp = () => {
      timer = setTimeout(() => addAfterLeaving());
    };
    document.addEventListener('pointerup', handlePointerUp);
    return () => {
      document.removeEventListener('pointerup', handlePointerUp);
      clearTimeout(timer);
    };
  }, [left]);

  function handleChange(event) {
    // Every name before a comma is complete, also in pasted text.
    const typed = event.target.value;
    const end = typed.lastIndexOf(',') + 1;
    setOpen(true);
    update(addNames(chips, splitNames(typed.slice(0, end))), end === 0 ? typed : typed.slice(end).trimStart());
  }

  function handleKeyDown(event) {
    // The keys belong to an input method while it composes text.
    if (event.nativeEvent.isComposing) return;
    if (expanded && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
      event.preventDefault();
      setActive(nextActiveIndex(activeIndex, event.key === 'ArrowDown' ? 1 : -1, options.length));
    } else if (expanded && event.key === 'Escape') {
      event.preventDefault();
      setOpen(false);
    } else if (event.key === 'Enter' && draft.trim() !== '') {
      event.preventDefault();
      add(expanded ? options[activeIndex].name : draft);
    } else if (event.key === 'Tab' && draft !== '') {
      add(draft);
    } else if (event.key === 'Backspace' && draft === '' && chips.length > 0) {
      event.preventDefault();
      remove(chips.length - 1);
    }
  }

  return (
    <Field id={id} label={label} hint={hint} error={error} required={required} className={className}>
      {(controlProps) => (
        <div className={styles.withSuggestions}>
          <div
            className={styles.chipsControl}
            data-disabled={disabled || undefined}
            data-invalid={error ? true : undefined}
            // The space around the chips belongs to the input.
            onMouseDown={(event) => {
              if (event.target === inputRef.current) return;
              event.preventDefault();
              inputRef.current.focus();
            }}
          >
            {chips.length > 0 ? (
              <ul role="list" aria-label="Added" className={styles.chips}>
                {chips.map((name, index) => (
                  <li key={name} className={styles.chip}>
                    <span className={styles.chipText}>{name}</span>
                    {disabled ? null : (
                      <button
                        type="button"
                        className={styles.chipRemove}
                        aria-label={`Remove ${name}`}
                        title={`Remove ${name}`}
                        onClick={() => remove(index)}
                      >
                        <CloseIcon />
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            ) : null}
            <input
              {...controlProps}
              {...props}
              ref={inputRef}
              className={styles.chipsInput}
              autoComplete="off"
              role="combobox"
              aria-autocomplete="list"
              aria-expanded={expanded}
              aria-controls={expanded ? listboxId : undefined}
              aria-activedescendant={expanded ? optionId(activeIndex) : undefined}
              value={draft}
              disabled={disabled}
              onChange={handleChange}
              onKeyDown={handleKeyDown}
              onFocus={(event) => {
                setLeft(false);
                onFocus?.(event);
              }}
              onBlur={() => {
                setOpen(false);
                setLeft(true);
              }}
            />
          </div>
          {expanded ? (
            <div
              ref={scrollIntoView}
              id={listboxId}
              role="listbox"
              aria-label={`${label} suggestions`}
              className={styles.suggestions}
            >
              {options.map(({ name, matchStart, matchEnd }, index) => (
                <div
                  key={name}
                  id={optionId(index)}
                  role="option"
                  aria-selected={index === activeIndex}
                  className={styles.suggestion}
                  // Keep the focus in the input while choosing with the mouse.
                  onMouseDown={(event) => event.preventDefault()}
                  onMouseMove={() => setActive(index)}
                  onClick={() => add(name)}
                >
                  {name.slice(0, matchStart)}
                  <strong>{name.slice(matchStart, matchEnd)}</strong>
                  {name.slice(matchEnd)}
                </div>
              ))}
            </div>
          ) : null}
        </div>
      )}
    </Field>
  );
}
