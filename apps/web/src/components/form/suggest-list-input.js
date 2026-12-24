import { useId, useLayoutEffect, useRef, useState } from 'react';

import { nextActiveIndex } from '../list-navigation.js';

import { Field } from './field.js';
import styles from './form.module.css';
import { replaceItemAt, suggestionsAt } from './list-text.js';

/**
 * A labelled text input for comma-separated names that suggests names for the
 * one at the text cursor. Any other name can be typed.
 *
 * `suggestions` are the names to offer, best first. `value` is the whole
 * text; `onValueChange(text)` gets it after typing or choosing. The first
 * match is highlighted: Enter or a click takes it, the arrow keys move,
 * Escape closes the list and a comma keeps the text as typed. With the list
 * closed, the keys work as in any input. Other props as for Input.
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
  ...props
}) {
  const listboxId = useId();
  const inputRef = useRef(null);
  const caretToSet = useRef(null);
  const [caret, setCaret] = useState(0);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);

  const options = open && !disabled ? suggestionsAt(value, caret, suggestions) : [];
  const expanded = options.length > 0;
  const activeIndex = Math.min(active, options.length - 1);
  const optionId = (index) => `${listboxId}-option-${index}`;

  // After a choice, the cursor goes behind the inserted name, not to the end.
  useLayoutEffect(() => {
    if (caretToSet.current === null) return;
    inputRef.current.setSelectionRange(caretToSet.current, caretToSet.current);
    caretToSet.current = null;
  });

  function choose(name) {
    const next = replaceItemAt(value, caret, name);
    caretToSet.current = next.caret;
    setCaret(next.caret);
    setOpen(false);
    onValueChange(next.text);
  }

  function handleChange(event) {
    setCaret(event.target.selectionStart);
    setActive(0);
    setOpen(true);
    onValueChange(event.target.value);
  }

  function handleSelect(event) {
    if (event.target.selectionStart === caret) return;
    setCaret(event.target.selectionStart);
    setActive(0);
  }

  function handleKeyDown(event) {
    // Enter and the arrows belong to an input method while it composes text.
    if (!expanded || event.nativeEvent.isComposing) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      setActive(nextActiveIndex(activeIndex, event.key === 'ArrowDown' ? 1 : -1, options.length));
    } else if (event.key === 'Enter') {
      event.preventDefault();
      choose(options[activeIndex].name);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      setOpen(false);
    }
  }

  return (
    <Field id={id} label={label} hint={hint} error={error} required={required} className={className}>
      {(controlProps) => (
        <div className={styles.withSuggestions}>
          <input
            {...controlProps}
            {...props}
            ref={inputRef}
            className={styles.control}
            autoComplete="off"
            role="combobox"
            aria-autocomplete="list"
            aria-expanded={expanded}
            aria-controls={expanded ? listboxId : undefined}
            aria-activedescendant={expanded ? optionId(activeIndex) : undefined}
            value={value}
            disabled={disabled}
            onChange={handleChange}
            onSelect={handleSelect}
            onKeyDown={handleKeyDown}
            onBlur={() => setOpen(false)}
          />
          {expanded ? (
            <div id={listboxId} role="listbox" aria-label={`${label} suggestions`} className={styles.suggestions}>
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
                  onClick={() => choose(name)}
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
