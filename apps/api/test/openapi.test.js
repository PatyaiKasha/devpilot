import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

import {
  errorResponseSchema,
  idSchema,
  paginationQueryShape,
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

async function itemRoutes(instance) {
  instance.post(
    '/items',
    {
      schema: {
        summary: 'Create an item',
        body: z.strictObject({ name: z.string().min(1).max(20) }),
        response: { 201: successResponseSchema(itemSchema), 400: errorResponseSchema },
      },
    },
    () => ({}),
  );
  instance.get(
    '/items/:itemId',
    {
      schema: {
        params: z.strictObject({ itemId: idSchema }),
        querystring: z.strictObject({ ...paginationQueryShape }),
        response: { 200: successResponseSchema(itemSchema) },
      },
    },
    () => ({}),
  );
}

describe('OpenAPI document', () => {
  it('is generated from the Zod route schemas', async () => {
    app = await createTestApp({ apiModules: [itemRoutes] });
    const document = app.swagger();

    expect(document.openapi).toBe('3.1.0');
    expect(document.info.title).toBe('DevPilot API');
    expect(document.security).toEqual([{ bearerAuth: [] }]);
    expect(document.components.securitySchemes).toEqual({
      bearerAuth: {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
        description: 'Supabase Auth access token of the signed-in user. Not used by a local installation (ADR-003).',
      },
    });

    const create = document.paths['/api/v1/items'].post;
    expect(create.summary).toBe('Create an item');
    expect(create.requestBody.content['application/json'].schema).toEqual({
      type: 'object',
      properties: { name: { type: 'string', minLength: 1, maxLength: 20 } },
      required: ['name'],
      additionalProperties: false,
    });
    const created = create.responses['201'].content['application/json'].schema;
    expect(created.properties.data.properties).toEqual({
      id: { type: 'string', minLength: 1 },
      name: { type: 'string', minLength: 1 },
    });
    expect(create.responses['400']).toEqual({ $ref: '#/components/responses/Error' });
    expect(create.responses['429']).toEqual(create.responses['400']);
    const errorBody = document.components.responses.Error.content['application/json'].schema;
    expect(errorBody.properties.error.required).toEqual(['code', 'message', 'requestId']);

    const read = document.paths['/api/v1/items/{itemId}'].get;
    expect(read.parameters).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ in: 'path', name: 'itemId', required: true }),
        expect.objectContaining({ in: 'query', name: 'page', required: false }),
        expect.objectContaining({ in: 'query', name: 'pageSize', required: false }),
      ]),
    );
  });

  it('documents only the business API', async () => {
    app = await createTestApp({ apiModules: [itemRoutes] });
    const paths = Object.keys(app.swagger().paths);
    expect(paths.length).toBeGreaterThan(0);
    for (const routePath of paths) expect(routePath).toMatch(/^\/api\/v1\//);
  });

  it('is served at /openapi.json outside production, without authentication', async () => {
    app = await createTestApp({
      apiModules: [itemRoutes],
      authAdapter: { authenticate: async () => null },
    });
    const response = await app.inject({ method: 'GET', url: '/openapi.json' });
    expect(response.statusCode).toBe(200);
    expect(response.headers['content-type']).toMatch(/^application\/json/);
    expect(response.json()).toEqual(app.swagger());
  });

  it('is not served in production', async () => {
    app = await createTestApp({
      env: { NODE_ENV: 'production' },
      authAdapter: { authenticate: async () => null },
    });
    const response = await app.inject({ method: 'GET', url: '/openapi.json' });
    expect(response.statusCode).toBe(404);
  });
});

const apiRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const docsDir = path.resolve(apiRoot, '../../docs');

/** `METHOD /path → success status` of every endpoint that contract §8 lists. */
function contractEndpoints(contract) {
  const section = contract.slice(contract.indexOf('\n## 8. '), contract.indexOf('\n## 9. '));
  const rows = [...section.matchAll(/^\| `([A-Z]+) (\/\S+)` \|.*\| (\d{3}) [^|]*\|$/gm)];
  // Overview and Search have a section of their own instead of a table row.
  const single = [...section.matchAll(/^`([A-Z]+) (\/\S+)`$/gm)].map((match) => [...match, '200']);
  return [...rows, ...single].map(
    ([, method, url, status]) => `${method} /api/v1${url.replaceAll(/:(\w+)/g, '{$1}')} → ${status}`,
  );
}

function documentedEndpoints(document) {
  return Object.entries(document.paths).flatMap(([url, operations]) =>
    Object.entries(operations).map(([method, { responses }]) => {
      const success = Object.keys(responses).filter((status) => status.startsWith('2'));
      return `${method.toUpperCase()} ${url} → ${success.join(', ')}`;
    }),
  );
}

describe('published document (docs/openapi.json)', () => {
  it('is up to date with the routes; after a change run `pnpm openapi`', async () => {
    app = await createTestApp();
    const published = JSON.parse(await readFile(path.join(docsDir, 'openapi.json'), 'utf8'));
    expect(published).toEqual(JSON.parse(JSON.stringify(app.swagger())));
  });

  it('documents 204 without content', async () => {
    app = await createTestApp();
    const { responses } = app.swagger().paths['/api/v1/tasks/{taskId}'].delete;
    expect(responses['204']).toEqual({ description: 'No content' });
  });

  it('has the version, the endpoints and the success statuses of the contract', async () => {
    app = await createTestApp();
    const document = app.swagger();
    const contract = await readFile(path.join(docsDir, '04-API_CONTRACTS.md'), 'utf8');
    expect(document.info.version).toBe(contract.match(/^\*\*Version:\*\* (\S+)/m)[1]);
    const endpoints = contractEndpoints(contract);
    expect(endpoints).toHaveLength(47);
    expect(documentedEndpoints(document).sort()).toEqual(endpoints.sort());
  });
});

describe('export script', () => {
  it('writes the document of the real app to a file', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'devpilot-openapi-'));
    try {
      const output = path.join(dir, 'openapi.json');
      await promisify(execFile)(process.execPath, ['scripts/export-openapi.js', output], {
        cwd: apiRoot,
        env: { PATH: process.env.PATH },
      });
      const document = JSON.parse(await readFile(output, 'utf8'));
      expect(document.openapi).toBe('3.1.0');
      expect(document.info.title).toBe('DevPilot API');
      expect(document.paths).toBeTypeOf('object');
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
