import Link from 'next/link';

import { Badge } from '../../../components/badge/badge.js';
import { StatusIndicator } from '../../../components/badge/status-indicator.js';
import { Button } from '../../../components/button/button.js';
import { classNames } from '../../../components/class-names.js';
import { formatDate, formatDateTime } from '../../projects/format.js';
import { enabledDisplay, profileHref } from '../agent-profile-display.js';

import styles from './agent-profile-table.module.css';

const VISIBLE_CAPABILITIES = 3;

/**
 * One page of agent profiles. The name opens the profile page; Duplicate
 * copies the configuration (`onDuplicate`); Enable / Disable flips whether it
 * can be selected (`onToggleEnabled`). `pendingIds` holds the profiles whose
 * change is being saved. No action here starts or runs an agent.
 */
export function AgentProfileTable({ profiles, pendingIds, onDuplicate, onToggleEnabled }) {
  return (
    <div className={styles.scroller}>
      <table className={styles.table}>
        <caption className={styles.visuallyHidden}>Agent profiles</caption>
        <thead>
          <tr>
            <th scope="col">Name</th>
            <th scope="col">Role</th>
            <th scope="col">State</th>
            <th scope="col">Updated</th>
            <th scope="col">
              <span className={styles.visuallyHidden}>Actions</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {profiles.map((profile) => {
            const pending = pendingIds.has(profile.id);
            const state = enabledDisplay(profile.isEnabled);
            return (
              <tr key={profile.id} className={classNames(!profile.isEnabled && styles.disabled)}>
                <th scope="row" className={styles.nameCell}>
                  <Link href={profileHref(profile)} className={styles.name}>
                    {profile.name}
                  </Link>
                  {profile.description ? <p className={styles.description}>{profile.description}</p> : null}
                  <Capabilities items={profile.capabilities} />
                </th>
                <td className={styles.role}>{profile.role}</td>
                <td className={styles.state}>
                  <StatusIndicator tone={state.tone} label={state.label} />
                </td>
                <td className={styles.date}>
                  <time dateTime={profile.updatedAt} title={formatDateTime(profile.updatedAt)}>
                    {formatDate(profile.updatedAt)}
                  </time>
                </td>
                <td className={styles.actions}>
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={pending}
                    aria-label={`Duplicate “${profile.name}”`}
                    onClick={() => onDuplicate(profile)}
                  >
                    Duplicate
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    loading={pending}
                    aria-label={`${profile.isEnabled ? 'Disable' : 'Enable'} “${profile.name}”`}
                    onClick={() => onToggleEnabled(profile)}
                  >
                    {profile.isEnabled ? 'Disable' : 'Enable'}
                  </Button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function Capabilities({ items }) {
  if (items.length === 0) return null;
  const hidden = items.length - VISIBLE_CAPABILITIES;
  return (
    <ul className={styles.capabilities} aria-label="Capabilities">
      {items.slice(0, VISIBLE_CAPABILITIES).map((item) => (
        <li key={item}>
          <Badge>{item}</Badge>
        </li>
      ))}
      {hidden > 0 ? (
        <li>
          <Badge title={items.slice(VISIBLE_CAPABILITIES).join(', ')}>+{hidden}</Badge>
        </li>
      ) : null}
    </ul>
  );
}
