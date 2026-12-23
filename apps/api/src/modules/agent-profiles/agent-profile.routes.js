import {
  agentProfileIdParamsSchema,
  agentProfileListResponseSchema,
  agentProfileResponseSchema,
  buildPaginationMeta,
  createAgentProfileInputSchema,
  duplicateAgentProfileInputSchema,
  errorResponseSchema,
  listAgentProfilesQuerySchema,
  updateAgentProfileInputSchema,
} from '@devpilot/contracts';

import { getActor } from '../../plugins/auth-plugin.js';

import { createAgentProfileRepository } from './agent-profile.repository.js';
import { createAgentProfileService } from './agent-profile.service.js';

const TAGS = ['Agent Profiles'];

/** Error responses a route can send, documented and checked like successes. */
function errors(...statuses) {
  return Object.fromEntries([401, 500, ...statuses].map((status) => [status, errorResponseSchema]));
}

const CONFIGURATION_NOTE =
  'An agent profile is saved configuration: `isEnabled` means selectable, never a run or execution state. ' +
  'Runs are separate records (`/executions`). `projectIds` and `knowledgeDocumentIds` are returned in ascending ID order.';

const REFERENCES_NOTE =
  'Every referenced tool, model, project and document must exist and be the actor\'s; a project or document ' +
  'being added must not be archived. Otherwise `422 INVALID_REFERENCE`, with one `details[]` entry per bad reference.';

/**
 * The five Agent Profiles endpoints (contract §8.6): configuration records,
 * not agent execution. No archive or delete in v1.
 *
 * @param {import('fastify').FastifyInstance} app
 * @param {{ service?: ReturnType<typeof createAgentProfileService> }} [options]
 */
export default async function agentProfileRoutes(app, { service } = {}) {
  const profiles = service ?? createAgentProfileService({ repository: createAgentProfileRepository(app.db) });

  app.get(
    '/agent-profiles',
    {
      schema: {
        tags: TAGS,
        summary: 'List agent profiles',
        description:
          '`q` matches name, role or description (case-insensitive); `role` selects an exact, case-sensitive role (G-20); ' +
          `\`isEnabled\` filters. Filters combine with AND. ${CONFIGURATION_NOTE}`,
        querystring: listAgentProfilesQuerySchema,
        response: { 200: agentProfileListResponseSchema, ...errors(400) },
      },
    },
    async (request) => {
      const { query } = request;
      const { items, totalItems } = await profiles.listAgentProfiles(getActor(request), query);
      return { data: items, meta: buildPaginationMeta({ page: query.page, pageSize: query.pageSize, totalItems }) };
    },
  );

  app.post(
    '/agent-profiles',
    {
      schema: {
        tags: TAGS,
        summary: 'Create an agent profile',
        description: `${REFERENCES_NOTE} ${CONFIGURATION_NOTE}`,
        body: createAgentProfileInputSchema,
        response: { 201: agentProfileResponseSchema, ...errors(400, 422) },
      },
    },
    async (request, reply) => {
      const profile = await profiles.createAgentProfile(getActor(request), request.body);
      return reply.code(201).send({ data: profile });
    },
  );

  app.get(
    '/agent-profiles/:profileId',
    {
      schema: {
        tags: TAGS,
        summary: 'Get an agent profile',
        description: CONFIGURATION_NOTE,
        params: agentProfileIdParamsSchema,
        response: { 200: agentProfileResponseSchema, ...errors(400, 404) },
      },
    },
    async (request) => ({
      data: await profiles.getAgentProfileById(getActor(request), request.params.profileId),
    }),
  );

  app.patch(
    '/agent-profiles/:profileId',
    {
      schema: {
        tags: TAGS,
        summary: 'Update an agent profile',
        description:
          'Partial update of editable fields. A given `projectIds` or `knowledgeDocumentIds` replaces the stored ' +
          'array as a whole, in one transaction. A reference the profile already has stays valid after its ' +
          `project or document is archived (G-08). ${REFERENCES_NOTE}`,
        params: agentProfileIdParamsSchema,
        body: updateAgentProfileInputSchema,
        response: { 200: agentProfileResponseSchema, ...errors(400, 404, 422) },
      },
    },
    async (request) => ({
      data: await profiles.updateAgentProfile(getActor(request), request.params.profileId, request.body),
    }),
  );

  app.post(
    '/agent-profiles/:profileId/duplicate',
    {
      schema: {
        tags: TAGS,
        summary: 'Duplicate an agent profile',
        description:
          'Creates a new profile from this one, with the references that are still valid: archived projects and ' +
          'documents are left out. Without `name`, the copy is named `<name> — Copy` (then `— Copy 2`, …), a name ' +
          'no other profile of the actor has. It never starts an agent.',
        params: agentProfileIdParamsSchema,
        body: duplicateAgentProfileInputSchema,
        response: { 201: agentProfileResponseSchema, ...errors(400, 404) },
      },
      // The body is optional (contract §8.6): a request without one is `{}`.
      preValidation: async (request) => {
        request.body ??= {};
      },
    },
    async (request, reply) => {
      const profile = await profiles.duplicateAgentProfile(getActor(request), request.params.profileId, request.body);
      return reply.code(201).send({ data: profile });
    },
  );
}
