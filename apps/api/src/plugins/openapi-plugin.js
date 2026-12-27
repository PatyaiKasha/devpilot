import { errorResponseSchema } from '@devpilot/contracts';
import swagger from '@fastify/swagger';
import fp from 'fastify-plugin';
import { z } from 'zod';

import { isZodSchema } from './zod-plugin.js';

export const OPENAPI_PATH = '/openapi.json';

/** Request parts are documented as clients send them, responses as the API returns them. */
const REQUEST_PARTS = ['body', 'querystring', 'params', 'headers'];

/** Zod → JSON Schema 2020-12, which OpenAPI 3.1 uses as is. */
export function toJsonSchema(schema, io) {
  if (!isZodSchema(schema)) return schema;
  const jsonSchema = z.toJSONSchema(schema, { io, unrepresentable: 'any' });
  delete jsonSchema.$schema;
  return jsonSchema;
}

/**
 * `@fastify/swagger` transform: converts the Zod schemas of a route and
 * documents only the business API. Health endpoints stay out of the document.
 */
export function createTransform(prefix) {
  return ({ schema, url }) => {
    if (!url.startsWith(prefix)) return { schema: { hide: true }, url };
    if (!schema) return { schema, url };

    const transformed = { ...schema };
    for (const part of REQUEST_PARTS) {
      if (schema[part]) transformed[part] = toJsonSchema(schema[part], 'input');
    }
    if (schema.response) {
      transformed.response = Object.fromEntries(
        Object.entries(schema.response).map(([status, value]) => [
          status,
          toJsonSchema(value, 'output'),
        ]),
      );
    }
    return { schema: transformed, url };
  };
}

const ERROR_RESPONSE_REF = '#/components/responses/Error';

/**
 * `@fastify/swagger` transformObject: every error has the same envelope
 * (contract §5), so the operations refer to one shared response instead of
 * repeating it.
 */
export function shareErrorResponse({ openapiObject }) {
  const envelope = JSON.stringify(toJsonSchema(errorResponseSchema, 'output'));
  const { components, paths } = openapiObject;
  for (const operation of Object.values(paths).flatMap((item) => Object.values(item))) {
    for (const [status, response] of Object.entries(operation.responses)) {
      const schema = response.content?.['application/json']?.schema;
      if (JSON.stringify(schema) !== envelope) continue;
      components.responses ??= {
        Error: { ...response, description: 'The error envelope; `error.code` says what went wrong (contract §10).' },
      };
      operation.responses[status] = { $ref: ERROR_RESPONSE_REF };
    }
  }
  return openapiObject;
}

/** The OpenAPI document's `info` block. `version` is the version of the contract document. */
export const OPENAPI_INFO = Object.freeze({
  title: 'DevPilot API',
  version: '1.12.0',
  description:
    'Generated from the shared Zod schemas (@devpilot/contracts). ' +
    'The authoritative contract is docs/04-API_CONTRACTS.md. ' +
    'A local installation needs no token and answers 403 FORBIDDEN to a foreign Host or Origin (contract §11).',
});

/**
 * Every `/api/v1` operation needs a Supabase access token (ADR-002, contract
 * §11), except in a local installation, which has no sign-in (ADR-003). Health endpoints are not in the document.
 */
export const OPENAPI_SECURITY_SCHEMES = Object.freeze({
  bearerAuth: Object.freeze({
    type: 'http',
    scheme: 'bearer',
    bearerFormat: 'JWT',
    description: 'Supabase Auth access token of the signed-in user. Not used by a local installation (ADR-003).',
  }),
});

/**
 * Collects every route registered after it into an OpenAPI 3.1 document
 * (`app.swagger()`). With `expose`, the document is also served at
 * `GET /openapi.json` (development and test only, outside `/api/v1`).
 *
 * @param {import('fastify').FastifyInstance} app
 * @param {{ prefix: string, expose: boolean }} options
 */
async function openapiPlugin(app, { prefix, expose }) {
  await app.register(swagger, {
    openapi: {
      openapi: '3.1.0',
      info: { ...OPENAPI_INFO },
      components: { securitySchemes: structuredClone(OPENAPI_SECURITY_SCHEMES) },
      security: [{ bearerAuth: [] }],
    },
    transform: createTransform(prefix),
    transformObject: shareErrorResponse,
  });

  if (expose) {
    app.get(OPENAPI_PATH, { schema: { hide: true } }, (_request, reply) =>
      reply.type('application/json; charset=utf-8').send(JSON.stringify(app.swagger())),
    );
  }
}

export default fp(openapiPlugin, { name: 'openapi', fastify: '5.x' });
