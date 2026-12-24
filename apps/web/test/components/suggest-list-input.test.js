// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { addNames, MAX_SUGGESTIONS, splitNames, suggestionsFor } from '../../src/components/form/list-text.js';
import { SuggestListInput } from '../../src/components/form/suggest-list-input.js';

const NAMES = ['JavaScript', 'Java', 'React', 'React Native', 'Next.js', 'Next.js Pages Router', 'Fastify'];

const namesFor = (text, chosen = []) => suggestionsFor(text, NAMES, chosen).map((option) => option.name);

describe('suggestionsFor', () => {
  it('matches the start of a name in any case, the exact name first', () => {
    expect(namesFor(' jav')).toEqual(['JavaScript', 'Java']);
    expect(namesFor('JAVA')).toEqual(['Java', 'JavaScript']);
  });

  it('matches a later word, after the names that start with the text, but not the middle of a word', () => {
    expect(namesFor('r')).toEqual(['React', 'React Native', 'Next.js Pages Router']);
    expect(namesFor('script')).toEqual([]);
  });

  it('suggests nothing without typed text, and no chosen name', () => {
    expect(namesFor('')).toEqual([]);
    expect(namesFor('  ')).toEqual([]);
    expect(namesFor('jav', ['java', 'React'])).toEqual(['JavaScript']);
  });

  it('says which part matched and limits the list', () => {
    expect(suggestionsFor('pag', NAMES, [])).toEqual([{ name: 'Next.js Pages Router', matchStart: 8, matchEnd: 11 }]);
    expect(suggestionsFor('a', Array.from({ length: 30 }, (_, index) => `a${index}`), [])).toHaveLength(MAX_SUGGESTIONS);
  });
});

describe('names', () => {
  it('splits text at commas and drops blank names', () => {
    expect(splitNames(' React ,, Zod, ')).toEqual(['React', 'Zod']);
  });

  it('adds only names that are not there yet, in any case', () => {
    expect(addNames(['React'], ['react', 'Zod', 'ZOD'])).toEqual(['React', 'Zod']);
  });
});

function renderInput({ initialValue = '', ...props } = {}) {
  const onSubmit = vi.fn((event) => event.preventDefault());
  let current = initialValue;
  function Example({ disabled }) {
    const [value, setValue] = useState(initialValue);
    current = value;
    return (
      <form onSubmit={onSubmit}>
        <SuggestListInput
          label="Tech stack"
          suggestions={NAMES}
          value={value}
          onValueChange={setValue}
          disabled={disabled}
          {...props}
        />
        <button type="submit">Save</button>
      </form>
    );
  }
  const view = render(<Example />);
  return {
    input: screen.getByRole('combobox', { name: 'Tech stack' }),
    onSubmit,
    value: () => current,
    disable: () => view.rerender(<Example disabled />),
  };
}

const optionNames = () => screen.queryAllByRole('option').map((option) => option.textContent);
const chipNames = () => screen.queryAllByRole('listitem').map((chip) => chip.textContent);
const activeOption = (input) => document.getElementById(input.getAttribute('aria-activedescendant'))?.textContent;

describe('SuggestListInput suggestions', () => {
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

  it('takes the highlighted suggestion with Enter, and submits only when the input is empty', async () => {
    const { input, onSubmit, value } = renderInput();
    await userEvent.type(input, 'rea{ArrowDown}{Enter}');
    expect(chipNames()).toEqual(['React Native']);
    expect(input.value).toBe('');
    expect(optionNames()).toEqual([]);

    await userEvent.type(input, 'fas{ArrowUp}{Enter}');
    expect(value()).toBe('React Native, Fastify');
    expect(onSubmit).not.toHaveBeenCalled();
    await userEvent.type(input, '{Enter}');
    expect(onSubmit).toHaveBeenCalledOnce();
  });

  it('takes a suggestion with a click and keeps the focus', async () => {
    const { input } = renderInput();
    await userEvent.type(input, 'jav');
    await userEvent.click(screen.getByRole('option', { name: 'Java' }));
    expect(chipNames()).toEqual(['Java']);
    expect(document.activeElement).toBe(input);
  });

  it('keeps the text as typed with Enter after Escape', async () => {
    const { input, onSubmit } = renderInput();
    await userEvent.type(input, 'Jav{Escape}');
    expect(optionNames()).toEqual([]);
    expect(input.value).toBe('Jav');
    await userEvent.type(input, '{Enter}');
    expect(chipNames()).toEqual(['Jav']);
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('leaves the keys to an input method that is composing text', async () => {
    const { input } = renderInput();
    await userEvent.type(input, 'Jav');
    fireEvent.keyDown(input, { key: 'Enter', isComposing: true });
    expect(chipNames()).toEqual([]);
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(chipNames()).toEqual(['JavaScript']);
  });
});

describe('SuggestListInput chips', () => {
  it('shows the names of the value as chips', () => {
    const { input } = renderInput({ initialValue: 'React, Zod' });
    expect(chipNames()).toEqual(['React', 'Zod']);
    expect(input.value).toBe('');
  });

  it('makes a chip at a comma, also in pasted text; the rest stays in the input and in the value', async () => {
    const { input, value } = renderInput();
    await userEvent.type(input, 'Jav,');
    expect(chipNames()).toEqual(['Jav']);
    await userEvent.paste('Zod, Vite,Pris');
    expect(chipNames()).toEqual(['Jav', 'Zod', 'Vite']);
    expect(input.value).toBe('Pris');
    expect(value()).toBe('Jav, Zod, Vite, Pris');
  });

  it('does not add a name twice', async () => {
    const { input, value } = renderInput({ initialValue: 'React' });
    await userEvent.type(input, 'react,');
    expect(input.value).toBe('');
    expect(value()).toBe('React');
  });

  it('removes a chip with its button and gives the focus to the input', async () => {
    const { input, value, onSubmit } = renderInput({ initialValue: 'React, Zod, Vite' });
    await userEvent.type(input, 'Jav');
    await userEvent.click(screen.getByRole('button', { name: 'Remove Zod' }));
    expect(chipNames()).toEqual(['React', 'Vite']);
    expect(input.value).toBe('Jav');
    expect(value()).toBe('React, Vite, Jav');
    expect(document.activeElement).toBe(input);

    screen.getByRole('button', { name: 'Remove React' }).focus();
    await userEvent.keyboard('{Enter}');
    expect(value()).toBe('Vite, Jav');
    expect(document.activeElement).toBe(input);
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('removes the last chip with Backspace, only when the input is empty', async () => {
    const { input, value } = renderInput({ initialValue: 'React, Zod' });
    await userEvent.type(input, 'a{Backspace}');
    expect(value()).toBe('React, Zod');
    await userEvent.type(input, '{Backspace}');
    expect(value()).toBe('React');
  });

  it('makes a chip of the text with Tab', async () => {
    const { input } = renderInput();
    await userEvent.type(input, 'Jav');
    await userEvent.tab();
    expect(chipNames()).toEqual(['Jav']);
    expect(optionNames()).toEqual([]);
    expect(document.activeElement).not.toBe(input);
  });

  it('makes a chip of the text after a press elsewhere has ended, not before', async () => {
    const user = userEvent.setup();
    const { input } = renderInput();
    await user.type(input, 'Jav');
    await user.pointer({ keys: '[MouseLeft>]', target: document.body });
    expect(optionNames()).toEqual([]);
    expect(input.value).toBe('Jav');
    expect(chipNames()).toEqual([]);
    await user.pointer({ keys: '[/MouseLeft]', target: document.body });
    await waitFor(() => expect(chipNames()).toEqual(['Jav']));
    expect(input.value).toBe('');
  });

  it('shows every name as a chip without a button while it is disabled', async () => {
    const { input, disable, value } = renderInput({ initialValue: 'React' });
    await userEvent.type(input, 'Zod');
    disable();
    expect(chipNames()).toEqual(['React', 'Zod']);
    expect(screen.queryByRole('button', { name: /^Remove/ })).toBeNull();
    expect(input.value).toBe('');
    expect(value()).toBe('React, Zod');
  });

  it('is described by its hint and error', () => {
    const { input } = renderInput({ hint: 'Use commas', error: 'Too many' });
    expect(input.getAttribute('aria-invalid')).toBe('true');
    const ids = input.getAttribute('aria-describedby').split(' ');
    expect(ids.map((id) => document.getElementById(id).textContent)).toEqual(['Too many', 'Use commas']);
  });
});
