import fp from 'fastify-plugin';
import { ERROR_CODES, ERROR_HTTP_STATUS } from '@devpilot/contracts';

import { ApiError } from '../common/errors/api-error.js';

const MESSAGES = Object.freeze({
  validation: 'The request contains invalid fields.',
  malformed: 'The request is malformed.',
  bodyTooLarge: 'The request body is too large.',
  unsupportedMediaType: 'The request content type is not supported.',
  notFound: 'The requested resource does not exist.',
  unauthorized: 'Authentication is required.',
  forbidden: 'The operation is not permitted.',
  rateLimited: 'Too many requests.',
  internal: 'An unexpected error occurred.',
});

function isZodError(error) {
  return error?.name === 'ZodError' && Array.isArray(error.issues);
}

/** Zod issues → contract `details[]` (`field` is the dotted path, omitted at the root). */
function zodIssuesToDetails(issues) {
  return issues.map((issue) => {
    const field = issue.path.map(String).join('.');
    return { ...(field ? { field } : {}), code: issue.code, message: issue.message };
  });
}

/** Fastify/Ajv validation errors (`error.validation`) → contract `details[]`. */
function fastifyValidationToDetails(validation) {
  return validation.map((item) => {
    const field = (item.instancePath ?? '').replace(/^\//, '').replaceAll('/', '.');
    return {
      ...(field ? { field } : {}),
      code: item.keyword ?? 'invalid',
      message: item.message ?? 'Invalid value.',
    };
  });
}

/** Errors Fastify raises for client mistakes (bad JSON, empty body, size, media type…). */
function clientErrorFromStatus(statusCode) {
  switch (statusCode) {
    case 401: {
      return { code: ERROR_CODES.UNAUTHORIZED, message: MESSAGES.unauthorized };
    }
    case 403: {
      return { code: ERROR_CODES.FORBIDDEN, message: MESSAGES.forbidden };
    }
    case 404: {
      return { code: ERROR_CODES.RESOURCE_NOT_FOUND, message: MESSAGES.notFound };
    }
    case 413: {
      return { code: ERROR_CODES.VALIDATION_ERROR, message: MESSAGES.bodyTooLarge };
    }
    case 415: {
      return { code: ERROR_CODES.VALIDATION_ERROR, message: MESSAGES.unsupportedMediaType };
    }
    case 429: {
      return { code: ERROR_CODES.RATE_LIMITED, message: MESSAGES.rateLimited };
    }
    default: {
      return { code: ERROR_CODES.VALIDATION_ERROR, message: MESSAGES.malformed };
    }
  }
}

/**
 * Maps any thrown value to `{ code, message, details? }` from the contract.
 * Only `ApiError` messages and validation details reach the client; anything
 * unexpected becomes a generic `INTERNAL_ERROR`.
 */
export function toErrorBody(error) {
  if (error instanceof ApiError) {
    return { code: error.code, message: error.message, details: error.details };
  }
  if (isZodError(error)) {
    return {
      code: ERROR_CODES.VALIDATION_ERROR,
      message: MESSAGES.validation,
      details: zodIssuesToDetails(error.issues),
    };
  }
  if (Array.isArray(error?.validation)) {
    return {
      code: ERROR_CODES.VALIDATION_ERROR,
      message: MESSAGES.validation,
      details: fastifyValidationToDetails(error.validation),
    };
  }
  const statusCode = error?.statusCode;
  if (Number.isInteger(statusCode) && statusCode >= 400 && statusCode < 500) {
    return clientErrorFromStatus(statusCode);
  }
  return { code: ERROR_CODES.INTERNAL_ERROR, message: MESSAGES.internal };
}

/** Sends the standard error envelope (contract §3). */
export function sendError(request, reply, { code, message, details }) {
  const statusCode = ERROR_HTTP_STATUS[code];
  const error = { code, message, requestId: request.id };
  if (details?.length) error.details = details;
  return reply.code(statusCode).type('application/json; charset=utf-8').send({ error });
}

/**
 * Central error handler and 404 handler: every non-2xx response uses the
 * standard envelope. Stack traces and internal messages are logged, never sent.
 */
function errorHandlerPlugin(app, _options, done) {
  app.setErrorHandler((error, request, reply) => {
    const body = toErrorBody(error);
    if (ERROR_HTTP_STATUS[body.code] >= 500) {
      request.log.error({ err: error, errorCode: body.code }, 'request failed');
    } else {
      request.log.info({ errorCode: body.code }, 'request rejected');
    }
    return sendError(request, reply, body);
  });

  app.setNotFoundHandler((request, reply) => {
    request.log.info({ errorCode: ERROR_CODES.RESOURCE_NOT_FOUND }, 'route not found');
    return sendError(request, reply, {
      code: ERROR_CODES.RESOURCE_NOT_FOUND,
      message: MESSAGES.notFound,
    });
  });

  done();
}

export default fp(errorHandlerPlugin, { name: 'error-handler', fastify: '5.x' });
