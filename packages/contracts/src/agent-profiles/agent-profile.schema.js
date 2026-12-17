import { z } from 'zod';

import { listResponseSchema, successResponseSchema } from '../common/api-response.schema.js';
import { idSchema, referenceIdArraySchema } from '../common/id.schema.js';
import { paginationQueryShape } from '../common/pagination.schema.js';
import { queryBooleanSchema, sortQueryShape } from '../common/query.schema.js';
import {
  nullableTextInputSchema,
  querySearchTextSchema,
  requiredTextInputSchema,
  stringArrayInputSchema,
  stringArraySchema,
} from '../common/text.schema.js';
import { dateTimeSchema } from '../common/timestamp.schema.js';

/** Agent Profile field limits (contract §7.6). */
export const AGENT_PROFILE_LIMITS = Object.freeze({
  NAME_MAX: 100,
  DESCRIPTION_MAX: 1000,
  ROLE_MAX: 80,
  INSTRUCTIONS_MAX: 20_000,
});

/**
 * Agent Profile DTO (contract §7.6): a saved configuration, never a running
 * agent. `isEnabled` means "selectable", not an execution state. `role` is
 * free text, not an enum. `capabilities` are string tags (contract §6,
 * G-04), not proof of live support. The preferred tool and model and the
 * project and document references are IDs; references stay stored when the
 * referenced record is archived later (G-08).
 */
export const agentProfileSchema = z.strictObject({
  id: idSchema,
  name: z.string().min(1).max(AGENT_PROFILE_LIMITS.NAME_MAX),
  description: z.string().max(AGENT_PROFILE_LIMITS.DESCRIPTION_MAX).nullable(),
  role: z.string().min(1).max(AGENT_PROFILE_LIMITS.ROLE_MAX),
  instructions: z.string().min(1).max(AGENT_PROFILE_LIMITS.INSTRUCTIONS_MAX),
  preferredToolId: idSchema.nullable(),
  preferredModelId: idSchema.nullable(),
  capabilities: stringArraySchema,
  projectIds: referenceIdArraySchema,
  knowledgeDocumentIds: referenceIdArraySchema,
  isEnabled: z.boolean(),
  createdAt: dateTimeSchema,
  updatedAt: dateTimeSchema,
});

/**
 * Editable fields (contract §7.6, §9): everything except `id` and the
 * timestamps. The service checks every reference: it must exist and belong
 * to the actor, and a project or document being added must not be archived
 * (`422 INVALID_REFERENCE`, G-08).
 */
const editableAgentProfileShape = {
  name: requiredTextInputSchema(AGENT_PROFILE_LIMITS.NAME_MAX),
  description: nullableTextInputSchema(AGENT_PROFILE_LIMITS.DESCRIPTION_MAX),
  role: requiredTextInputSchema(AGENT_PROFILE_LIMITS.ROLE_MAX),
  instructions: requiredTextInputSchema(AGENT_PROFILE_LIMITS.INSTRUCTIONS_MAX),
  preferredToolId: idSchema.nullable(),
  preferredModelId: idSchema.nullable(),
  capabilities: stringArrayInputSchema,
  projectIds: referenceIdArraySchema,
  knowledgeDocumentIds: referenceIdArraySchema,
  isEnabled: z.boolean(),
};

/**
 * `POST /agent-profiles` body: `name`, `role` and `instructions` required;
 * `description` and the preferred IDs default to null, the arrays to `[]`,
 * `isEnabled` to true (contract §7.6).
 */
export const createAgentProfileInputSchema = z.strictObject({
  name: editableAgentProfileShape.name,
  description: editableAgentProfileShape.description.default(null),
  role: editableAgentProfileShape.role,
  instructions: editableAgentProfileShape.instructions,
  preferredToolId: editableAgentProfileShape.preferredToolId.default(null),
  preferredModelId: editableAgentProfileShape.preferredModelId.default(null),
  capabilities: editableAgentProfileShape.capabilities.default([]),
  projectIds: editableAgentProfileShape.projectIds.default([]),
  knowledgeDocumentIds: editableAgentProfileShape.knowledgeDocumentIds.default([]),
  isEnabled: editableAgentProfileShape.isEnabled.default(true),
});

/**
 * `PATCH /agent-profiles/:profileId` body: a partial create payload with at
 * least one field (contract §9). Omitted fields stay unchanged; arrays are
 * replaced as a whole (contract §7.6).
 */
export const updateAgentProfileInputSchema = z
  .strictObject(editableAgentProfileShape)
  .partial()
  .refine((input) => Object.keys(input).length > 0, {
    message: 'At least one editable field is required',
  });

/**
 * `POST /agent-profiles/:profileId/duplicate` body (contract §8.6): optional,
 * and so is `name`; an omitted body is the same as `{}`. Without a name the
 * server picks a copy name that does not conflict.
 */
export const duplicateAgentProfileInputSchema = z
  .strictObject({ name: editableAgentProfileShape.name.optional() })
  .default({});

export const AGENT_PROFILE_SORT_FIELDS = Object.freeze(['name', 'createdAt', 'updatedAt']);

/**
 * `GET /agent-profiles` query (contract §8.6, G-03, G-11, G-17). Filters
 * combine with AND. `role` is trimmed and, like the field, 1–80 characters.
 */
export const listAgentProfilesQuerySchema = z.strictObject({
  ...paginationQueryShape,
  q: querySearchTextSchema,
  isEnabled: queryBooleanSchema.optional(),
  role: requiredTextInputSchema(AGENT_PROFILE_LIMITS.ROLE_MAX).optional(),
  ...sortQueryShape(AGENT_PROFILE_SORT_FIELDS),
});

/** Path params of `/agent-profiles/:profileId` routes. */
export const agentProfileIdParamsSchema = z.strictObject({ profileId: idSchema });

/** `{ data: AgentProfile }`: create, get, update and duplicate. */
export const agentProfileResponseSchema = successResponseSchema(agentProfileSchema);

/** `{ data: AgentProfile[], meta }`: `GET /agent-profiles`. */
export const agentProfileListResponseSchema = listResponseSchema(agentProfileSchema);
