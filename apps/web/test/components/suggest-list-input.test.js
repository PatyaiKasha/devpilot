// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { MAX_SUGGESTIONS, replaceItemAt, suggestionsAt } from '../../src/components/form/list-text.js';
import { SuggestListInput } from '../../src/components/form/suggest-list-input.js';

const NAMES = ['JavaScript', 'Java', 'React', 'React Native', 'Next.js', 'Next.js Pages Router', 'Fastify'];

const namesAt = (text, caret = text.length) => suggestionsAt(text, caret, NAMES).map((option) => option.name);

describe('suggestionsAt', () => {
  it('matches the start of a name in any case, the exact name first', () => {
    expect(namesAt('jav')).toEqual(['JavaScript', 'Java']);
    expect(namesAt('JAVA')).toEqual(['Java', 'JavaScript']);
  });

  it('matches a later word, after the names that start with the text, but not the middle of a word', () => {
    expect(namesAt('r')).toEqual(['React', 'React Native', 'Next.js Pages Router']);
    expect(namesAt('script')).toEqual([]);
  });

  it('suggests nothing without typed text', () => {
    expect(namesAt('')).toEqual([]);
    expect(namesAt('React, ')).toEqual([]);
    expect(namesAt('React', 0)).toEqual([]);
    expect(namesAt(',React', 0)).toEqual([]);
  });

  it('looks at the item at the cursor and leaves out the names of the others', () => {
    expect(namesAt('Jav, Fastify', 3)).toEqual(['JavaScript', 'Java']);
    expect(namesAt('java, React, Jav')).toEqual(['JavaScript']);
  });

  it('says which part matched and limits the list', () => {
    expect(suggestionsAt('pag', 3, NAMES)).toEqual([{ name: 'Next.js Pages Router', matchStart: 8, matchEnd: 11 }]);
    expect(suggestionsAt('a', 1, Array.from({ length: 30 }, (_, index) => `a${index}`))).toHaveLength(MAX_SUGGESTIONS);
  });
});

describe('replaceItemAt', () => {
  it('completes the last item and starts the next one', () => {
    expect(replaceItemAt('rea', 3, 'React')).toEqual({ text: 'React, ', caret: 7 });
    expect(replaceItemAt('React,fas', 9, 'Fastify')).toEqual({ text: 'React, Fastify, ', caret: 16 });
  });

  it('replaces an item in the middle and leaves the rest', () => {
    expect(replaceItemAt('React, fas, Zod', 10, 'Fastify')).toEqual({ text: 'React, Fastify, Zod', caret: 14 });
  });
});

function renderInput({ initialValue = '', ...props } = {}) {
  const onSubmit = vi.fn((event) => event.preventDefault());
  function Example() {
    const [value, setValue] = useState(initialValue);
    return (
      <form onSubmit={onSubmit}>
        <SuggestListInput label="Tech stack" suggestions={NAMES} value={value} onValueChange={setValue} {...props} />
        <button type="submit">Save</button>
      </form>
    );
  }
  render(<Example />);
  return { input: screen.getByRole('combobox', { name: 'Tech stack' }), onSubmit };
}

const optionNames = () => screen.queryAllByRole('option').map((option) => option.textContent);
const activeOption = (input) => document.getElementById(input.getAttribute('aria-activedescendant'))?.textContent;

describe('SuggestListInput', () => {
  it('opens while typing and highlights the first suggestion', async () => {
    const { input } = renderInput();
    expect(input.getAttribute('aria-expanded')).toBe('false');
    await userEvent.type(input, 'Jav');
    expect(optionNames()).toEqual(['JavaScript', 'Java']);
    expect(input.getAttribute('aria-expanded')).toBe('true');
    expect(input.getAttribute('aria-controls')).toBe(screen.getByRole('listbox').id);
    expect(activeOption(input)).toBe('JavaScript');
    expect(screen.getByRole('option', { selected: true }).textContent).toBe('JavaScript');
  });

  it('takes the highlighted suggestion with Enter, and submits only when the list is closed', async () => {
    const { input, onSubmit } = renderInput();
    await userEvent.type(input, 'rea{ArrowDown}{Enter}');
    expect(input.value).toBe('React Native, ');
    expect(optionNames()).toEqual([]);
    expect(onSubmit).not.toHaveBeenCalled();

    await userEvent.type(input, 'fas{ArrowUp}{Enter}{Enter}');
    expect(input.value).toBe('React Native, Fastify, ');
    expect(onSubmit).toHaveBeenCalledOnce();
  });

  it('takes a suggestion with a click and keeps the focus', async () => {
    const { input } = renderInput();
    await userEvent.type(input, 'jav');
    await userEvent.click(screen.getByRole('option', { name: 'Java' }));
    expect(input.value).toBe('Java, ');
    expect(document.activeElement).toBe(input);
  });

  it('completes an item in the middle and puts the cursor behind it', async () => {
    const { input } = renderInput({ initialValue: 'React, , Zod' });
    await userEvent.type(input, 'fas{Enter}', { initialSelectionStart: 7, initialSelectionEnd: 7 });
    expect(input.value).toBe('React, Fastify, Zod');
    expect(input.selectionStart).toBe('React, Fastify'.length);
  });

  it('keeps the text as typed after Escape or a comma', async () => {
    const { input } = renderInput();
    await userEvent.type(input, 'Jav{Escape}');
    expect(optionNames()).toEqual([]);
    expect(input.value).toBe('Jav');
    await userEvent.type(input, 'a');
    expect(optionNames()).toEqual(['Java', 'JavaScript']);
    await userEvent.type(input, ',');
    expect(optionNames()).toEqual([]);
    expect(input.value).toBe('Java,');
  });

  it('leaves Enter to an input method that is composing text', async () => {
    const { input } = renderInput();
    await userEvent.type(input, 'Jav');
    fireEvent.keyDown(input, { key: 'Enter', isComposing: true });
    expect(input.value).toBe('Jav');
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(input.value).toBe('JavaScript, ');
  });

  it('closes when the focus leaves', async () => {
    const { input } = renderInput();
    await userEvent.type(input, 'Jav');
    await userEvent.tab();
    expect(optionNames()).toEqual([]);
    expect(input.value).toBe('Jav');
  });

  it('is described by its hint and error', () => {
    const { input } = renderInput({ hint: 'Use commas', error: 'Too many' });
    expect(input.getAttribute('aria-invalid')).toBe('true');
    const ids = input.getAttribute('aria-describedby').split(' ');
    expect(ids.map((id) => document.getElementById(id).textContent)).toEqual(['Too many', 'Use commas']);
  });
});
