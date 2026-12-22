import { createRemoteJWKSet, errors, jwtVerify } from 'jose';

import { isUuid } from '../common/ids.js';

import { createActor } from './actor.js';

/**
 * Asymmetric algorithms of Supabase JWT signing keys. Shared-secret (HS256)
 * tokens are never accepted (ADR-002).
 */
export const ACCEPTED_ALGORITHMS = Object.freeze(['ES256', 'RS256']);

/** How long a request may wait for the JWKS before it fails with `500`. */
export const JWKS_TIMEOUT_MS = 3000;

/** `Authorization: Bearer <compact JWS>`: three base64url parts. */
const BEARER_PATTERN = /^Bearer ([\w-]+\.[\w-]+\.[\w-]+)$/i;

/**
 * Errors that mean this token is not acceptable: malformed, badly signed, not
 * signed by a key of the set, wrong algorithm, or failed claims (`exp`, `nbf`,
 * `iss`, `aud`). Only these become `401`. Every other error, including a
 * plain `JOSEError` for a JWKS response that is not 200 or not JSON, means the
 * API cannot verify any token right now: it is rethrown and becomes `500`, so
 * an outage never looks like a bad session.
 */
const TOKEN_REJECTIONS = [
  errors.JOSEAlgNotAllowed,
  errors.JOSENotSupported,
  errors.JWSInvalid,
  errors.JWSSignatureVerificationFailed,
  errors.JWTInvalid,
  errors.JWTClaimValidationFailed,
  errors.JWTExpired, // not a subclass of JWTClaimValidationFailed in jose 6
  errors.JWKSNoMatchingKey,
  errors.JWKSMultipleMatchingKeys,
];

/** The JWKS of a Supabase Auth issuer: `<issuer>/.well-known/jwks.json`. */
export function jwksUrlFor(issuer) {
  return new URL(`${issuer}/.well-known/jwks.json`);
}

/** The compact JWS of a Bearer `Authorization` header, or null. */
export function bearerToken(header) {
  if (typeof header !== 'string') return null;
  return BEARER_PATTERN.exec(header)?.[1] ?? null;
}

function isTokenRejection(error) {
  return TOKEN_REJECTIONS.some((type) => error instanceof type);
}

/**
 * Supabase Auth adapter (ADR-002, D-012). Verifies the access token locally
 * against the issuer's JWKS, which `jose` fetches once and caches, refetching
 * for an unknown key ID (key rotation). It checks the signature, `iss`, `aud`,
 * `exp` and `nbf`, and requires a UUID `sub`, which becomes the actor and so
 * the `owner_id` of every record (D-013).
 *
 * A missing, malformed or rejected token yields `null`, so the auth plugin
 * answers `401` without saying why; the reason is logged at debug level only.
 * Any other failure (the JWKS cannot be fetched, answers an HTTP error or is
 * not a valid key set) is rethrown and becomes `500 INTERNAL_ERROR`.
 *
 * @param {object} options
 * @param {string} options.issuer Expected `iss`; also locates the JWKS.
 * @param {string} options.audience Expected `aud` (`authenticated` for Supabase).
 * @param {Parameters<typeof jwtVerify>[1]} [options.keySet] Overrides the
 *   remote JWKS (tests).
 * @returns {import('./auth-adapter.js').AuthAdapter}
 */
export function createSupabaseAuthAdapter({
  issuer,
  audience,
  keySet = createRemoteJWKSet(jwksUrlFor(issuer), { timeoutDuration: JWKS_TIMEOUT_MS }),
}) {
  const verifyOptions = Object.freeze({
    issuer,
    audience,
    algorithms: [...ACCEPTED_ALGORITHMS],
    requiredClaims: ['exp', 'sub'],
  });

  return Object.freeze({
    name: 'supabase',
    async authenticate(request) {
      const token = bearerToken(request.headers.authorization);
      if (!token) return null;

      let payload;
      try {
        ({ payload } = await jwtVerify(token, keySet, verifyOptions));
      } catch (error) {
        if (!isTokenRejection(error)) throw error;
        request.log?.debug({ reason: error.code }, 'access token rejected');
        return null;
      }

      if (!isUuid(payload.sub)) {
        request.log?.debug({ reason: 'ERR_SUB_NOT_UUID' }, 'access token rejected');
        return null;
      }
      return createActor(payload.sub.toLowerCase());
    },
  });
}
