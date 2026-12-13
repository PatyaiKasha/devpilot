import {
  errorResponseSchema,
  idSchema,
  listResponseSchema,
  paginationQueryShape,
  queryBooleanSchema,
  sortQueryShape,
  successResponseSchema,
} from '@devpilot/contracts';
import { afterEach, describe, expect, it } from 'vitest';
import { z } from 'zod';

import { createTestApp } from './helpers.js';

let app;
afterEach(async () => {
  await app?.close();
  app = undefined;
});

const itemSchema = z.strictObject({ id: idSchema, name: z.string().min(1) });
const createBodySchema = z.strictObject({ name: z.string().trim().min(1).max(20) });
const listQuerySchema = z.strictObject({
  ...paginationQueryShape,
  ...sortQueryShape(['updatedAt', 'name']),
  includeArchived: queryBooleanSchema.default(false),
});

const ITEM_ID = '00000000-0000-4000-8000-0000000000aa';

/** A test-only route module, registered under /api/v1 like a real one. */
async function itemRoutes(app) {
  app.post(
    '/items',
    {
      schema: {
        body: createBodySchema,
        response: { 201: successResponseSchema(itemSchema), 400: errorResponseSchema },
      },
    },
    async (request, reply) => reply.code(201).send({ data: { id: ITEM_ID, ...request.body } }),
  );

  app.get(
    '/items',
    {
      schema: {
        querystring: listQuerySchema,
        response: { 200: listResponseSchema(itemSchema) },
      },
    },
    // Echoes the parsed query through `name` so the test can see it.
    (request) => ({
      data: [{ id: ITEM_ID, name: JSON.stringify(request.query) }],
      meta: { page: request.query.page, pageSize: request.query.pageSize, totalItems: 1, totalPages: 1 },
    }),
  );

  app.get(
    '/items/:itemId',
    {
      schema: {
        params: z.strictObject({ itemId: idSchema }),
        response: { 200: successResponseSchema(itemSchema) },
      },
    },
    (request) => {
      // Simulates a mapper bug: a persistence field leaks into the DTO.
      if (request.params.itemId === 'leaky') {
        return { data: { id: ITEM_ID, name: 'Leaky', owner_id: 'secret' } };
      }
      if (request.params.itemId === 'invalid') return { data: { id: ITEM_ID, name: '' } };
      return { data: { id: request.params.itemId, name: 'Item' } };
    },
  );
}

function testApp(options = {}) {
  return createTestApp({ apiModules: [itemRoutes], ...options });
}

function expectValidationError(response) {
  expect(response.statusCode).toBe(400);
  const body = response.json();
  expect(errorResponseSchema.safeParse(body).success).toBe(true);
  expect(body.error.code).toBe('VALIDATION_ERROR');
  return body.error;
}

describe('request validation with shared Zod schemas', () => {
  it('passes the parsed body to the handler', async () => {
    app = await testApp();
    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/items',
      payload: { name: '  Trimmed  ' },
    });
    expect(response.statusCode).toBe(201);
    expect(response.json()).toEqual({ data: { id: ITEM_ID, name: 'Trimmed' } });
  });

  it('rejects an invalid body with 400 VALIDATION_ERROR and field details', async () => {
    app = await testApp();
    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/items',
      payload: { name: 'x'.repeat(21) },
    });
    const error = expectValidationError(response);
    expect(error.details).toEqual([expect.objectContaining({ field: 'name', code: 'too_big' })]);
  });

  it('rejects unknown body fields (strict objects)', async () => {
    app = await testApp();
    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/items',
      payload: { name: 'Ok', ownerId: 'someone-else' },
    });
    const error = expectValidationError(response);
    expect(error.details[0].code).toBe('unrecognized_keys');
  });

  it('rejects a missing body', async () => {
    app = await testApp();
    const response = await app.inject({ method: 'POST', url: '/api/v1/items' });
    expectValidationError(response);
  });

  it('applies query defaults and converts query strings', async () => {
    app = await testApp();
    const defaults = await app.inject({ method: 'GET', url: '/api/v1/items' });
    expect(defaults.statusCode).toBe(200);
    expect(JSON.parse(defaults.json().data[0].name)).toEqual({
      page: 1,
      pageSize: 20,
      sortBy: 'updatedAt',
      sortOrder: 'desc',
      includeArchived: false,
    });

    const explicit = await app.inject({
      method: 'GET',
      url: '/api/v1/items?page=2&pageSize=5&sortBy=name&sortOrder=asc&includeArchived=true',
    });
    expect(JSON.parse(explicit.json().data[0].name)).toEqual({
      page: 2,
      pageSize: 5,
      sortBy: 'name',
      sortOrder: 'asc',
      includeArchived: true,
    });
  });

  it.each([
    ['pageSize=101', 'pageSize'],
    ['page=1.5', 'page'],
    ['sortBy=createdAt', 'sortBy'],
    ['includeArchived=1', 'includeArchived'],
    ['page=1&page=2', 'page'],
  ])('rejects the query %s', async (query, field) => {
    app = await testApp();
    const response = await app.inject({ method: 'GET', url: `/api/v1/items?${query}` });
    const error = expectValidationError(response);
    expect(error.details.map((detail) => detail.field)).toContain(field);
  });

  it('rejects unknown query parameters', async () => {
    app = await testApp();
    const response = await app.inject({ method: 'GET', url: '/api/v1/items?status=done' });
    expect(expectValidationError(response).details[0].code).toBe('unrecognized_keys');
  });

  it('validates path params', async () => {
    app = await testApp();
    const response = await app.inject({ method: 'GET', url: `/api/v1/items/${ITEM_ID}` });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ data: { id: ITEM_ID, name: 'Item' } });
  });

  it('authenticates before validating', async () => {
    app = await testApp({ authAdapter: { authenticate: async () => null } });
    const response = await app.inject({ method: 'POST', url: '/api/v1/items', payload: {} });
    expect(response.statusCode).toBe(401);
  });
});

describe('response serialization against shared schemas', () => {
  it('never sends a response with fields outside its schema', async () => {
    app = await testApp();
    const response = await app.inject({ method: 'GET', url: '/api/v1/items/leaky' });
    expect(response.statusCode).toBe(500);
    const body = response.json();
    expect(errorResponseSchema.safeParse(body).success).toBe(true);
    expect(body.error.code).toBe('INTERNAL_ERROR');
    expect(response.body).not.toContain('secret');
    expect(response.body).not.toContain('owner_id');
  });

  it('turns an invalid response into 500 INTERNAL_ERROR, not 400', async () => {
    app = await testApp();
    const response = await app.inject({ method: 'GET', url: '/api/v1/items/invalid' });
    expect(response.statusCode).toBe(500);
    expect(response.json().error.code).toBe('INTERNAL_ERROR');
  });
});

describe('route schema rules', () => {
  it('refuses a business route without a response schema at startup', async () => {
    async function noResponseSchema(instance) {
      instance.get('/bare', { schema: { querystring: z.strictObject({}) } }, () => ({ data: {} }));
    }
    await expect(createTestApp({ apiModules: [noResponseSchema] })).rejects.toThrow(
      /GET \/api\/v1\/bare: business routes must declare schema\.response/,
    );
  });

  it('refuses a hand-written JSON Schema at startup', async () => {
    async function jsonSchemaRoute(instance) {
      instance.post(
        '/json-schema',
        {
          schema: {
            body: { type: 'object', properties: { name: { type: 'string' } } },
            response: { 200: successResponseSchema(itemSchema) },
          },
        },
        () => ({ data: { id: ITEM_ID, name: 'x' } }),
      );
    }
    await expect(createTestApp({ apiModules: [jsonSchemaRoute] })).rejects.toThrow(
      /route schemas must be Zod schemas/,
    );
  });
});
