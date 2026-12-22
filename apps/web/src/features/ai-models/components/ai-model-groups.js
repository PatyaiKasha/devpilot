import { Badge } from '../../../components/badge/badge.js';
import { StatusIndicator } from '../../../components/badge/status-indicator.js';
import { Button } from '../../../components/button/button.js';
import { formatContextWindow, formatPrice, groupModelsByProvider, UNKNOWN } from '../ai-model-display.js';

import styles from './catalog.module.css';

const VISIBLE_CAPABILITIES = 4;

/**
 * One page of models, grouped by provider (a heading and a table each). The
 * name opens the model (`onOpen`); the Preferred action marks or clears the
 * preferred model (`onTogglePreferred`). `pendingIds` holds the models whose
 * change is being saved.
 */
export function AiModelGroups({ models, providersById, pendingIds, onOpen, onTogglePreferred }) {
  return (
    <div className={styles.groups}>
      {groupModelsByProvider(models, providersById).map((group) => {
        const title = group.provider ? group.provider.name : 'Unknown provider';
        return (
          <section key={group.providerId} aria-label={title}>
            <h3 className={styles.groupTitle}>{title}</h3>
            <div className={styles.scroller}>
              <table className={styles.table}>
                <caption className={styles.visuallyHidden}>{`Models of ${title}`}</caption>
                <thead>
                  <tr>
                    <th scope="col">Model</th>
                    <th scope="col">Context window</th>
                    <th scope="col">Input / 1M tokens</th>
                    <th scope="col">Output / 1M tokens</th>
                    <th scope="col">Preferred</th>
                    <th scope="col">
                      <span className={styles.visuallyHidden}>Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {group.models.map((model) => (
                    <ModelRow
                      key={model.id}
                      model={model}
                      pending={pendingIds.has(model.id)}
                      onOpen={onOpen}
                      onTogglePreferred={onTogglePreferred}
                    />
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        );
      })}
    </div>
  );
}

function ModelRow({ model, pending, onOpen, onTogglePreferred }) {
  return (
    <tr>
      <th scope="row" className={styles.nameCell}>
        <button type="button" className={styles.name} onClick={() => onOpen(model)}>
          {model.name}
        </button>
        {model.modelKey ? <p className={styles.key}>{model.modelKey}</p> : null}
        {model.description ? <p className={styles.description}>{model.description}</p> : null}
        <Capabilities items={model.capabilities} />
      </th>
      <td className={styles.number}>
        <Value text={formatContextWindow(model.contextWindow)} />
      </td>
      <td className={styles.number}>
        <Value text={formatPrice(model.inputPricePerMillion, model.currency)} />
      </td>
      <td className={styles.number}>
        <Value text={formatPrice(model.outputPricePerMillion, model.currency)} />
      </td>
      <td>
        {model.isPreferred ? (
          <StatusIndicator tone="accent" label="Preferred" />
        ) : (
          <span className={styles.muted}>—</span>
        )}
      </td>
      <td className={styles.actions}>
        <Button
          variant="ghost"
          size="sm"
          loading={pending}
          aria-label={model.isPreferred ? `Clear preferred: “${model.name}”` : `Make preferred: “${model.name}”`}
          onClick={() => onTogglePreferred(model)}
        >
          {model.isPreferred ? 'Clear preferred' : 'Make preferred'}
        </Button>
      </td>
    </tr>
  );
}

/** A metadata value; "unknown" is set apart so it never reads as a number. */
function Value({ text }) {
  return text === UNKNOWN ? <span className={styles.unknown}>{UNKNOWN}</span> : text;
}

function Capabilities({ items }) {
  if (items.length === 0) return null;
  const hidden = items.length - VISIBLE_CAPABILITIES;
  return (
    <ul className={styles.tags} aria-label="Capabilities">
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
