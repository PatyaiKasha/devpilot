import { EXECUTION_LIMITS } from '@devpilot/contracts';
import { useId } from 'react';

import { classNames } from '../../../components/class-names.js';
import { Checkbox } from '../../../components/form/checkbox.js';

import styles from './agents-picker.module.css';

const MAX = EXECUTION_LIMITS.AGENTS_MAX;

/**
 * The agents that the main agent of a run may start: a checkbox for each of
 * `profiles`, and "Can edit files" for a ticked one. `value` is
 * `[{ agentProfileId, canEdit }]`; `refusedIds` marks the ones the API did not
 * accept, and `notice` says what the form changed here by itself.
 */
export function AgentsPicker({ name, profiles, value, onChange, disabled, error, notice, refusedIds }) {
  const baseId = useId();
  const chosen = new Map(value.map((agent) => [agent.agentProfileId, agent]));
  const isFull = value.length >= MAX;
  // The form moves the focus to the box with the field's name: one that needs an answer and is enabled.
  const focusId = refusedIds[0] ?? value[0]?.agentProfileId ?? profiles[0]?.id;

  const toggle = (id) =>
    onChange(chosen.has(id) ? value.filter((agent) => agent.agentProfileId !== id) : [...value, { agentProfileId: id, canEdit: false }]);
  const setCanEdit = (id, canEdit) =>
    onChange(value.map((agent) => (agent.agentProfileId === id ? { ...agent, canEdit } : agent)));

  return (
    <fieldset
      className={styles.picker}
      aria-describedby={[error && `${baseId}-error`, `${baseId}-hint`].filter(Boolean).join(' ')}
    >
      <legend className={styles.legend}>Other agents</legend>
      <p id={`${baseId}-hint`} className={styles.hint}>
        Optional. The agent of the run can start the ones you add and give them work. At most {MAX}.
      </p>
      {/* Always there, so that a screen reader announces what appears in it. */}
      <div role="status" className={styles.hint}>
        {notice ? <p>{notice}</p> : null}
        {isFull ? <p>{MAX} agents are added, which is the most a run can have. Untick one to add another.</p> : null}
      </div>
      {profiles.length === 0 ? (
        <p className={styles.hint}>There are no other enabled profiles.</p>
      ) : (
        <ul className={classNames(styles.list, error && styles.invalid)}>
          {profiles.map((profile) => {
            const agent = chosen.get(profile.id);
            return (
              <li key={profile.id} className={styles.item}>
                <Checkbox
                  name={profile.id === focusId ? name : undefined}
                  label={profile.name}
                  hint={profile.role}
                  error={refusedIds.includes(profile.id) ? 'This profile no longer exists. Untick it.' : undefined}
                  checked={agent !== undefined}
                  disabled={disabled || (isFull && !agent)}
                  onChange={() => toggle(profile.id)}
                />
                {agent ? (
                  <Checkbox
                    className={styles.canEdit}
                    label={
                      <>
                        Can edit files <span className={styles.visuallyHidden}>({profile.name})</span>
                      </>
                    }
                    checked={agent.canEdit}
                    disabled={disabled}
                    onChange={(event) => setCanEdit(profile.id, event.target.checked)}
                  />
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
      {error ? (
        <p id={`${baseId}-error`} className={styles.error}>
          {error}
        </p>
      ) : null}
    </fieldset>
  );
}
