import { isUuid } from '../../common/ids.js';

import { invalidProjectFolder, invalidProjectPath, projectAlreadyArchived, projectNotArchived, projectNotFound } from './project.errors.js';
import { toProjectDto } from './project.mapper.js';

/**
 * Project use cases (architecture §6.1). Inputs are already parsed by the
 * contract schemas (trimmed, defaults applied); the service enforces the
 * lifecycle rules and returns DTOs.
 *
 * Lifecycle writes are conditional (`WHERE status = …`), so concurrent
 * archive/restore/PATCH calls cannot rewrite timestamps or edit an archived
 * project; a miss is then explained by re-reading the project.
 *
 * @param {{ repository: ReturnType<typeof import('./project.repository.js').createProjectRepository>,
 *   resolvePath: (localPath: string) => Promise<string | null>,
 *   listFolders: (folderPath: string | undefined) => Promise<object | null>, now?: () => Date }} deps
 *   `resolvePath` returns the real path of an allowed project folder, or null;
 *   `listFolders` the subfolders of an allowed folder, or null.
 */
export function createProjectService({ repository, resolvePath, listFolders, now = () => new Date() }) {
  /** The project, or 404 for a malformed, unknown or foreign ID. */
  async function findOrThrow(actor, projectId) {
    if (!isUuid(projectId)) throw projectNotFound();
    const project = await repository.findById(actor.id, projectId);
    if (!project) throw projectNotFound();
    return project;
  }

  /** `input` with `localPath` replaced by its real path; 422 for a folder that cannot be used. */
  async function withRealPath(input) {
    if (typeof input.localPath !== 'string') return input;
    const localPath = await resolvePath(input.localPath);
    if (localPath === null) throw invalidProjectPath();
    return { ...input, localPath };
  }

  /** Runs a write that only applies while the project has `status`. */
  async function writeWhileStatus(actor, projectId, status, data, wrongStatusError) {
    if (!isUuid(projectId)) throw projectNotFound();
    const updated = await repository.updateWhereStatus(actor.id, projectId, status, data);
    if (updated) return toProjectDto(updated);
    await findOrThrow(actor, projectId);
    throw wrongStatusError();
  }

  return {
    async listProjects(actor, query) {
      const { items, totalItems } = await repository.list(actor.id, query);
      return { items: items.map(toProjectDto), totalItems };
    },

    /** Folders to choose a `localPath` from: those of the computer, so no actor owns them. */
    async listProjectFolders(folderPath) {
      const listing = await listFolders(folderPath);
      if (listing === null) throw invalidProjectFolder();
      return listing;
    },

    async createProject(actor, input) {
      return toProjectDto(await repository.create(actor.id, await withRealPath(input)));
    },

    async getProjectById(actor, projectId) {
      return toProjectDto(await findOrThrow(actor, projectId));
    },

    /** PATCH: active projects only (G-07); status and timestamps are not editable. */
    async updateProject(actor, projectId, input) {
      // 404 and 409 come before the look at the disk.
      if (typeof input.localPath === 'string' && (await findOrThrow(actor, projectId)).status !== 'active') {
        throw projectAlreadyArchived();
      }
      return writeWhileStatus(actor, projectId, 'active', await withRealPath(input), projectAlreadyArchived);
    },

    archiveProject(actor, projectId) {
      return writeWhileStatus(
        actor,
        projectId,
        'active',
        { status: 'archived', archivedAt: now() },
        projectAlreadyArchived,
      );
    },

    restoreProject(actor, projectId) {
      return writeWhileStatus(
        actor,
        projectId,
        'archived',
        { status: 'active', archivedAt: null },
        projectNotArchived,
      );
    },
  };
}
