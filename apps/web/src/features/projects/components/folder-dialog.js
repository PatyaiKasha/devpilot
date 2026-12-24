import { PROJECT_FOLDERS_MAX } from '@devpilot/contracts';
import { useRef, useState } from 'react';

import { Badge } from '../../../components/badge/badge.js';
import { Button } from '../../../components/button/button.js';
import { Dialog } from '../../../components/dialog/dialog.js';
import { EmptyState } from '../../../components/empty-state/empty-state.js';
import { ErrorState } from '../../../components/error-state/error-state.js';
import { Skeleton } from '../../../components/skeleton/skeleton.js';
import { useApiResource } from '../../../hooks/use-api-resource.js';
import { listProjectFolders } from '../projects-api.js';

import styles from './folder-dialog.module.css';

/**
 * Chooses the local folder of a project by browsing the folders that the
 * server allows (contract §7.9). `onChoose(path)` gets a Git working tree;
 * the server checks it again when the project is saved.
 */
export function FolderDialog({ open, onClose, onChoose }) {
  // Mounted only while open, so it starts from the top every time.
  return open ? <FolderBrowser onClose={onClose} onChoose={onChoose} /> : null;
}

function FolderBrowser({ onClose, onChoose }) {
  const locationRef = useRef(null);
  /** The folder to show; null for the allowed folders. */
  const [path, setPath] = useState(null);
  /** The allowed folder when there is only one: it is opened at once, and nothing is above it. */
  const [onlyRoot, setOnlyRoot] = useState(null);

  const { status, data: listing, error, reload } = useApiResource(`folders:${path ?? ''}`, async (signal) => {
    const loaded = await listProjectFolders(path, { signal });
    if (path !== null || loaded.folders.length !== 1) return loaded;
    const [root] = loaded.folders;
    const opened = await listProjectFolders(root.path, { signal });
    setOnlyRoot(root.path);
    return opened;
  });

  function openFolder(nextPath) {
    setPath(nextPath);
    // The pressed button is about to go; keep the focus in the dialog.
    locationRef.current?.focus();
  }

  const shownPath = listing ? listing.path : path;
  const canGoUp = shownPath !== null && shownPath !== onlyRoot;

  return (
    <Dialog
      open
      onClose={onClose}
      title="Choose a local folder"
      description="Open the Git folder of the project, then choose it."
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" disabled={!listing?.isGitWorkingTree} onClick={() => onChoose(listing.path)}>
            Choose this folder
          </Button>
        </>
      }
    >
      <div className={styles.location}>
        <p ref={locationRef} className={styles.path} tabIndex={-1} aria-live="polite" data-autofocus>
          {shownPath ?? 'Allowed folders'}
        </p>
        {listing?.isGitWorkingTree ? <Badge>Git</Badge> : null}
        {canGoUp ? (
          <Button size="sm" onClick={() => openFolder(listing?.parentPath ?? null)}>
            {listing?.parentPath ? 'Up' : 'Allowed folders'}
          </Button>
        ) : null}
      </div>
      <div className={styles.content} aria-busy={status === 'loading'}>
        {status === 'loading' ? <Skeleton lines={5} /> : null}
        {status === 'error' ? (
          <ErrorState title="The folder could not be opened" headingLevel={3} error={error} onRetry={reload} />
        ) : null}
        {listing ? <FolderList listing={listing} onOpen={openFolder} /> : null}
      </div>
    </Dialog>
  );
}

function FolderList({ listing, onOpen }) {
  if (listing.folders.length === 0) {
    return listing.path === null ? (
      <EmptyState
        headingLevel={3}
        title="No allowed folders"
        description="Set PROJECT_ROOTS in the settings of DevPilot to an existing folder that holds your projects, then restart DevPilot."
      />
    ) : (
      <p className={styles.note}>No subfolders.</p>
    );
  }
  return (
    <>
      <ul className={styles.list} aria-label="Folders">
        {listing.folders.map((folder) => (
          <li key={folder.path}>
            <button type="button" className={styles.folder} onClick={() => onOpen(folder.path)}>
              <span className={styles.name}>{folder.name}</span>{' '}
              {folder.isGitWorkingTree ? <Badge>Git</Badge> : null}
            </button>
          </li>
        ))}
      </ul>
      {listing.truncated ? (
        <p className={styles.note}>Only the first {PROJECT_FOLDERS_MAX} folders are shown. Type the path of another one in the form.</p>
      ) : null}
    </>
  );
}
