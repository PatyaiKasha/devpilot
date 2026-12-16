// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { Checkbox } from '../../src/components/form/checkbox.js';
import { Input } from '../../src/components/form/input.js';
import { Select } from '../../src/components/form/select.js';
import { Textarea } from '../../src/components/form/textarea.js';

const descriptionOf = (element) =>
  (element.getAttribute('aria-describedby') ?? '')
    .split(' ')
    .filter(Boolean)
    .map((id) => document.getElementById(id).textContent)
    .join(' | ');

describe.each([
  ['Input', (props) => <Input {...props} />, 'textbox'],
  ['Textarea', (props) => <Textarea {...props} />, 'textbox'],
  ['Select', (props) => <Select options={[{ value: 'a', label: 'A' }]} {...props} />, 'combobox'],
])('%s', (_, renderControl, role) => {
  it('is labelled by its label', () => {
    render(renderControl({ label: 'Name' }));
    expect(screen.getByRole(role, { name: 'Name' })).toBeTruthy();
  });

  it('is described by its hint and error and marked invalid on error', () => {
    render(renderControl({ label: 'Name', hint: 'Shown to you only', error: 'Name is required' }));
    const control = screen.getByRole(role, { name: 'Name' });
    expect(control.getAttribute('aria-invalid')).toBe('true');
    expect(descriptionOf(control)).toBe('Name is required | Shown to you only');
  });

  it('is valid and undescribed without hint or error', () => {
    render(renderControl({ label: 'Name' }));
    const control = screen.getByRole(role, { name: 'Name' });
    expect(control.hasAttribute('aria-invalid')).toBe(false);
    expect(control.hasAttribute('aria-describedby')).toBe(false);
  });

  it('marks required controls natively and keeps the marker out of the name', () => {
    render(renderControl({ label: 'Name', required: true }));
    expect(screen.getByRole(role, { name: 'Name' }).required).toBe(true);
  });

  it('keeps a hidden label as the accessible name', () => {
    render(renderControl({ label: 'Status of “One”', hideLabel: true }));
    const control = screen.getByRole(role, { name: 'Status of “One”' });
    expect(document.querySelector(`label[for="${control.id}"]`).className).toMatch(/visuallyHidden/);
  });

  it('gives each instance its own id', () => {
    render(
      <>
        {renderControl({ label: 'First' })}
        {renderControl({ label: 'Second' })}
      </>,
    );
    expect(screen.getByRole(role, { name: 'First' }).id).not.toBe(screen.getByRole(role, { name: 'Second' }).id);
  });
});

describe('Input', () => {
  it('passes input props through and reports typing', async () => {
    const onChange = vi.fn();
    render(<Input label="Name" placeholder="Project name" onChange={onChange} />);
    const input = screen.getByPlaceholderText('Project name');
    await userEvent.type(input, 'Dev');
    expect(input.value).toBe('Dev');
    expect(onChange).toHaveBeenCalledTimes(3);
  });
});

describe('Select', () => {
  it('renders the placeholder and options and reports the choice', async () => {
    const onChange = vi.fn();
    render(
      <Select
        label="Status"
        placeholder="Choose a status"
        options={[
          { value: 'active', label: 'Active' },
          { value: 'archived', label: 'Archived', disabled: true },
        ]}
        onChange={onChange}
      />,
    );
    const select = screen.getByRole('combobox', { name: 'Status' });
    expect([...select.options].map((option) => option.textContent)).toEqual(['Choose a status', 'Active', 'Archived']);
    expect(select.options[2].disabled).toBe(true);
    await userEvent.selectOptions(select, 'active');
    expect(select.value).toBe('active');
    expect(onChange).toHaveBeenCalledOnce();
  });
});

describe('Checkbox', () => {
  it('is labelled, described by its hint and error, and toggles', async () => {
    // Read during the event: React puts a controlled box back afterwards.
    const onChange = vi.fn((event) => event.target.checked);
    render(<Checkbox label="Enabled" hint="Shown to you only" error="Choose one" checked={false} onChange={onChange} />);
    const box = screen.getByRole('checkbox', { name: 'Enabled' });
    expect(box.getAttribute('aria-invalid')).toBe('true');
    expect(descriptionOf(box)).toBe('Choose one | Shown to you only');
    await userEvent.click(screen.getByText('Enabled'));
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange.mock.results[0].value).toBe(true);
  });

  it('is valid and undescribed without hint or error', () => {
    render(<Checkbox label="Enabled" defaultChecked />);
    const box = screen.getByRole('checkbox', { name: 'Enabled' });
    expect(box.checked).toBe(true);
    expect(box.hasAttribute('aria-invalid')).toBe(false);
    expect(box.hasAttribute('aria-describedby')).toBe(false);
  });
});
