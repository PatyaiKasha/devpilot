import { Badge } from '../../../components/badge/badge.js';
import { Button } from '../../../components/button/button.js';
import { ErrorState } from '../../../components/error-state/error-state.js';
import { Skeleton } from '../../../components/skeleton/skeleton.js';
import { useApiResource } from '../../../hooks/use-api-resource.js';
import { formatDateTime } from '../format.js';
import pageStyles from '../project-pages.module.css';
import { getProjectGitHub } from '../projects-api.js';

import styles from './project-github.module.css';

/**
 * Open pull requests, open issues and latest commits of the project's
 * repository, read from GitHub (contract §7.10, ADR-006). For projects with
 * an address on github.com only. A failure stays inside the panel.
 */
export function ProjectGitHub({ projectId }) {
  const github = useApiResource(`github:${projectId}`, (signal) => getProjectGitHub(projectId, { signal }));

  return (
    <section className={pageStyles.panel} aria-labelledby="project-github">
      <div className={pageStyles.panelHeader}>
        <h2 id="project-github" className={pageStyles.panelTitle}>
          GitHub
        </h2>
        {github.status === 'error' ? null : (
          <Button size="sm" variant="ghost" onClick={github.reload} aria-label="Refresh GitHub data">
            Refresh
          </Button>
        )}
      </div>
      <GitHubContent github={github} />
    </section>
  );
}

function GitHubContent({ github }) {
  if (github.status === 'loading') {
    return (
      <div role="status" aria-busy="true">
        <span className={pageStyles.visuallyHidden}>Loading data from GitHub…</span>
        <Skeleton lines={5} />
      </div>
    );
  }
  if (github.status === 'error') {
    return <ErrorState title="Could not load data from GitHub" headingLevel={3} error={github.error} onRetry={github.reload} />;
  }

  const { repository, pullRequests, issues, commits, fetchedAt } = github.data;
  return (
    <>
      <p className={styles.repository}>
        <ExternalLink href={repository.url}>{repository.fullName}</ExternalLink>
        {repository.isPrivate ? <Badge>Private</Badge> : null}
      </p>
      <GitHubList
        id="pull-requests"
        title="Open pull requests"
        list={pullRequests}
        allUrl={`${repository.url}/pulls`}
        renderItem={(item) => <IssueItem key={item.number} item={item} />}
      />
      <GitHubList
        id="issues"
        title="Open issues"
        list={issues}
        allUrl={`${repository.url}/issues`}
        renderItem={(item) => <IssueItem key={item.number} item={item} />}
      />
      <GitHubList
        id="commits"
        title="Latest commits"
        list={commits}
        allUrl={`${repository.url}/commits`}
        renderItem={(item) => <CommitItem key={item.sha} item={item} />}
      />
      <p className={styles.meta}>
        Loaded from GitHub: <time dateTime={fetchedAt}>{formatDateTime(fetchedAt)}</time>
      </p>
    </>
  );
}

function GitHubList({ id, title, list, allUrl, renderItem }) {
  const headingId = `project-github-${id}`;
  return (
    <div className={styles.group}>
      <h3 id={headingId} className={styles.groupTitle}>
        {title}
      </h3>
      {list === null ? (
        <p className={pageStyles.muted}>Not available: turned off in the repository, or the token may not read it.</p>
      ) : null}
      {list?.items.length === 0 ? (
        <p className={pageStyles.muted}>{list.hasMore ? 'None among the latest entries.' : 'None.'}</p>
      ) : null}
      {list?.items.length > 0 ? (
        <ul className={styles.list} aria-labelledby={headingId}>
          {list.items.map(renderItem)}
        </ul>
      ) : null}
      {list?.hasMore ? (
        <p>
          <ExternalLink href={allUrl}>{`${title} on GitHub`}</ExternalLink>
        </p>
      ) : null}
    </div>
  );
}

function IssueItem({ item }) {
  return (
    <li className={styles.item}>
      <ExternalLink href={item.url}>{`#${item.number} ${item.title}`}</ExternalLink>
      <span className={styles.meta}>
        {item.isDraft ? <Badge>Draft</Badge> : null}
        {item.author ? <span>{item.author}</span> : null}
        <span>
          Updated <time dateTime={item.updatedAt}>{formatDateTime(item.updatedAt)}</time>
        </span>
      </span>
    </li>
  );
}

function CommitItem({ item }) {
  return (
    <li className={styles.item}>
      <ExternalLink href={item.url}>{`${item.sha.slice(0, 7)} ${item.title}`}</ExternalLink>
      <span className={styles.meta}>
        {item.author ? <span>{item.author}</span> : null}
        {item.committedAt ? <time dateTime={item.committedAt}>{formatDateTime(item.committedAt)}</time> : null}
      </span>
    </li>
  );
}

function ExternalLink({ href, children }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={styles.link}>
      {children}
    </a>
  );
}
