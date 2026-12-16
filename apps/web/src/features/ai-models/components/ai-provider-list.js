import styles from './catalog.module.css';
import { WebsiteLink } from './website-link.js';

/** The providers as a table; the name opens the provider (`onOpen`). */
export function AiProviderList({ providers, onOpen }) {
  return (
    <div className={styles.scroller}>
      <table className={styles.table}>
        <caption className={styles.visuallyHidden}>AI providers</caption>
        <thead>
          <tr>
            <th scope="col">Name</th>
            <th scope="col">Website</th>
            <th scope="col">Notes</th>
          </tr>
        </thead>
        <tbody>
          {providers.map((provider) => (
            <tr key={provider.id}>
              <th scope="row" className={styles.nameCell}>
                <button type="button" className={styles.name} onClick={() => onOpen(provider)}>
                  {provider.name}
                </button>
              </th>
              <td className={styles.website}>
                <WebsiteLink url={provider.websiteUrl} />
              </td>
              <td className={styles.notes}>
                {provider.notes ? <p className={styles.description}>{provider.notes}</p> : <span className={styles.muted}>—</span>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
