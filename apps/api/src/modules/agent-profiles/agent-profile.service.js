import { AGENT_PROFILE_LIMITS } from '@devpilot/contracts';

import { isUuid } from '../../common/ids.js';

import { agentProfileNotFound, invalidReference } from './agent-profile.errors.js';
import { toAgentProfileDto } from './agent-profile.mapper.js';

const COPY_SUFFIX = ' — Copy';

/**
 * The first free copy name: `<name> — Copy`, then `<name> — Copy 2`, `… 3`.
 * The original name is shortened (and trailing spaces dropped) when the
 * result would exceed the name limit (contract §7.6).
 *
 * @param {string} name
 * @param {Set<string>} taken
 */
export function nextCopyName(name, taken) {
  for (let n = 1; ; n += 1) {
    const suffix = n === 1 ? COPY_SUFFIX : `${COPY_SUFFIX} ${n}`;
    const candidate = `${name.slice(0, AGENT_PROFILE_LIMITS.NAME_MAX - suffix.length).trimEnd()}${suffix}`;
    if (!taken.has(candidate)) return candidate;
  }
}

/**
 * UUIDs are case-insensitive (ADR-001), but the contract's uniqueness check on
 * the arrays (G-05) is not: written IDs are lower-cased and deduplicated, so
 * `A…` and `a…` never become two join rows (a primary key error).
 */
function normalizeReferences(input) {
  const normalized = { ...input };
  for (const field of ['projectIds', 'knowledgeDocumentIds']) {
    if (input[field] !== undefined) normalized[field] = [...new Set(input[field].map((id) => id.toLowerCase()))];
  }
  return normalized;
}

/**
 * Agent Profile use cases (architecture §6.5): saved configuration, never a
 * running agent. Nothing here starts, schedules or calls anything. Inputs are
 * already parsed by the contract schemas (trimmed, defaults applied); the
 * service enforces the reference rules and returns DTOs.
 *
 * - Every reference must be the actor's: `preferredToolId`,
 *   `preferredModelId`, each of `projectIds` and `knowledgeDocumentIds`.
 *   A malformed, unknown or foreign ID is `422 INVALID_REFERENCE`
 *   (contract §7.6, architecture §6.5), with one `details[]` entry each.
 * - A project or document being added must not be archived (G-08). One the
 *   profile already references stays valid when it is archived later, also
 *   when a PATCH sends it again.
 * - Arrays are replaced as a whole, in the same transaction as the other
 *   fields (contract §7.6, §9).
 * - Duplicate copies the profile with the references that are still valid
 *   (archived projects and documents are dropped) and, without a name, a
 *   free copy name (contract §8.6).
 * - No archive or delete in v1.
 *
 * @param {{ repository: ReturnType<typeof import('./agent-profile.repository.js').createAgentProfileRepository> }} deps
 */
export function createAgentProfileService({ repository }) {
  /**
   * Checks the references of a create or PATCH payload inside the write
   * transaction; throws one `INVALID_REFERENCE` listing every bad one.
   * `current` holds the IDs the profile already references (PATCH only).
   */
  async function requireReferences(repo, actor, input, current = { projectIds: [], knowledgeDocumentIds: [] }) {
    const details = [];
    const notFound = (field, label) => details.push({ field, code: 'not_found', message: `The ${label} does not exist.` });

    for (const [field, label, exists] of [
      ['preferredToolId', 'AI tool', (id) => repo.toolExists(actor.id, id)],
      ['preferredModelId', 'AI model', (id) => repo.modelExists(actor.id, id)],
    ]) {
      const id = input[field];
      if (id === undefined || id === null) continue;
      if (!isUuid(id) || !(await exists(id))) notFound(field, label);
    }

    for (const [field, label, lock] of [
      ['projectIds', 'project', (ids) => repo.lockProjects(actor.id, ids)],
      ['knowledgeDocumentIds', 'knowledge document', (ids) => repo.lockDocuments(actor.id, ids)],
    ]) {
      const ids = input[field];
      if (ids === undefined) continue;
      const found = new Map((await lock(ids.filter(isUuid))).map((row) => [row.id.toLowerCase(), row]));
      const kept = new Set(current[field].map((id) => id.toLowerCase()));
      ids.forEach((id, index) => {
        const row = found.get(id.toLowerCase());
        if (!row) notFound(`${field}.${index}`, label);
        else if (row.archived && !kept.has(id.toLowerCase())) {
          details.push({ field: `${field}.${index}`, code: 'archived', message: `The ${label} is archived.` });
        }
      });
    }

    if (details.length > 0) throw invalidReference(details);
  }

  /** The profile locked for this transaction, or 404 for a malformed, unknown or foreign ID. */
  async function lockOrThrow(repo, actor, profileId) {
    const profile = await repo.lockProfile(actor.id, profileId);
    if (!profile) throw agentProfileNotFound();
    return profile;
  }

  return {
    async listAgentProfiles(actor, query) {
      const { items, totalItems } = await repository.list(actor.id, query);
      return { items: items.map(toAgentProfileDto), totalItems };
    },

    createAgentProfile(actor, input) {
      return repository.transaction(async (repo) => {
        await requireReferences(repo, actor, input);
        return toAgentProfileDto(await repo.create(actor.id, normalizeReferences(input)));
      });
    },

    /** 404 for a malformed, unknown or foreign ID alike (contract §10, ADR-001). */
    async getAgentProfileById(actor, profileId) {
      if (!isUuid(profileId)) throw agentProfileNotFound();
      const profile = await repository.findById(actor.id, profileId);
      if (!profile) throw agentProfileNotFound();
      return toAgentProfileDto(profile);
    },

    /** An unknown profile answers 404 before any reference is checked. */
    async updateAgentProfile(actor, profileId, input) {
      if (!isUuid(profileId)) throw agentProfileNotFound();
      return repository.transaction(async (repo) => {
        const profile = await lockOrThrow(repo, actor, profileId);
        const current = toAgentProfileDto(profile);
        await requireReferences(repo, actor, input, current);
        return toAgentProfileDto(await repo.update(profileId, normalizeReferences(input)));
      });
    },

    /** A new profile with the source's fields; `isEnabled` is copied too. */
    async duplicateAgentProfile(actor, profileId, input) {
      if (!isUuid(profileId)) throw agentProfileNotFound();
      return repository.transaction(async (repo) => {
        const source = toAgentProfileDto(await lockOrThrow(repo, actor, profileId));
        const active = (rows) => rows.filter((row) => !row.archived).map((row) => row.id).sort();
        const projectIds = active(await repo.lockProjects(actor.id, source.projectIds));
        const knowledgeDocumentIds = active(await repo.lockDocuments(actor.id, source.knowledgeDocumentIds));

        let { name } = input;
        if (name === undefined) {
          await repo.lockCopyNames(actor.id);
          name = nextCopyName(source.name, new Set(await repo.namesContaining(actor.id, COPY_SUFFIX)));
        }

        const copy = await repo.create(actor.id, {
          name,
          description: source.description,
          role: source.role,
          instructions: source.instructions,
          preferredToolId: source.preferredToolId,
          preferredModelId: source.preferredModelId,
          capabilities: source.capabilities,
          projectIds,
          knowledgeDocumentIds,
          isEnabled: source.isEnabled,
        });
        return toAgentProfileDto(copy);
      });
    },
  };
}
