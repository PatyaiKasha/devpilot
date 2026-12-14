import { useId } from 'react';

import { DarkThemeIcon, LightThemeIcon, SystemThemeIcon } from '../icons/shell-icons.js';

import styles from './theme-switcher.module.css';

const OPTIONS = [
  { value: 'system', label: 'System theme', icon: SystemThemeIcon },
  { value: 'light', label: 'Light theme', icon: LightThemeIcon },
  { value: 'dark', label: 'Dark theme', icon: DarkThemeIcon },
];

/**
 * A segmented radio group: System (follow the OS), Light, Dark. Native radio
 * inputs, so arrow keys move between options. Controlled: `value` and
 * `onChange(value)`.
 */
export function ThemeSwitcher({ value, onChange }) {
  const name = useId();
  return (
    <fieldset className={styles.switcher}>
      <legend className={styles.visuallyHidden}>Theme</legend>
      {OPTIONS.map(({ value: option, label, icon: Icon }) => (
        <label key={option} className={styles.option} title={label}>
          <input
            type="radio"
            name={name}
            value={option}
            checked={value === option}
            onChange={() => onChange(option)}
            className={styles.visuallyHidden}
          />
          <Icon />
          <span className={styles.visuallyHidden}>{label}</span>
        </label>
      ))}
    </fieldset>
  );
}
