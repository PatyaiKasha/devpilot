import fp from 'fastify-plugin';

/**
 * Route schemas are the shared Zod schemas from `@devpilot/contracts`
 * (contract §13): the same objects validate requests, check responses and
 * generate OpenAPI. Hand-written JSON Schema is refused at startup.
 */

export function isZodSchema(schema) {
  return typeof schema?.safeParse === 'function' && typeof schema?._zod === 'object';
}

function assertZodSchema(schema, where) {
  if (!isZodSchema(schema)) {
    throw new TypeError(`${where}: route schemas must be Zod schemas from @devpilot/contracts`);
  }
}

/**
 * A response that does not match its declared schema is a server bug: it is
 * never sent, and it must not reach the client as `400 VALIDATION_ERROR`
 * (which a raw `ZodError` would map to), so it is wrapped into a plain error
 * that the error handler turns into `500 INTERNAL_ERROR`.
 */
export class ResponseValidationError extends Error {
  constructor(where, zodError) {
    super(`${where}: response does not match its schema`, { cause: zodError });
    this.name = 'ResponseValidationError';
    this.issues = zodError.issues;
  }
}

/**
 * Validates body, params, querystring and headers with `schema.safeParse`.
 * The parsed value (defaults applied, query strings converted) replaces the
 * raw input; a failure is the `ZodError`, which the error handler maps to
 * `400 VALIDATION_ERROR` with `details[]`.
 */
export function zodValidatorCompiler({ schema, method, url, httpPart }) {
  assertZodSchema(schema, `${method} ${url} ${httpPart}`);
  return (data) => {
    const result = schema.safeParse(data);
    return result.success ? { value: result.data } : { error: result.error };
  };
}

/** Parses every response against the schema declared for its status code, then serializes it. */
export function zodSerializerCompiler({ schema, method, url, httpStatus }) {
  const where = `${method} ${url} ${httpStatus}`;
  assertZodSchema(schema, where);
  return (payload) => {
    const result = schema.safeParse(payload);
    if (!result.success) throw new ResponseValidationError(where, result.error);
    return JSON.stringify(result.data);
  };
}

function zodPlugin(app, _options, done) {
  app.setValidatorCompiler(zodValidatorCompiler);
  app.setSerializerCompiler(zodSerializerCompiler);
  done();
}

export default fp(zodPlugin, { name: 'zod', fastify: '5.x' });

/**
 * `onRoute` hook for the business API: every route must declare a response
 * schema, so nothing leaves `/api/v1` unchecked or undocumented.
 */
export function requireResponseSchema(routeOptions) {
  const response = routeOptions.schema?.response;
  if (!response || Object.keys(response).length === 0) {
    const methods = [routeOptions.method].flat().join(',');
    throw new Error(`${methods} ${routeOptions.url}: business routes must declare schema.response`);
  }
}
