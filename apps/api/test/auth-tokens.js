// Test issuer for the Supabase auth adapter: real key pairs and signed JWTs,
// shaped like Supabase access tokens, without a Supabase project.
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from 'jose';

export const TEST_ISSUER = 'https://test-project.supabase.co/auth/v1';
export const TEST_AUDIENCE = 'authenticated';

/**
 * Creates signing keys and a matching key set.
 *
 * - `keySet`: the local JWKS the adapter verifies against (instead of fetching).
 * - `jwks`: the public JWKS document, to serve over HTTP.
 * - `sign(claims, options)`: a compact JWT. Claims default to a valid token
 *   (`iss`, `aud`, `sub`, `iat`, `exp` in one hour); pass `undefined` for a
 *   claim to leave it out. Options: `alg` (`ES256` default, or `RS256`),
 *   `kid`, `key` (another private key), `header` (extra protected header).
 */
export async function createTestIssuer() {
  const es256 = await generateKeyPair('ES256');
  const rs256 = await generateKeyPair('RS256');
  const keys = {
    ES256: { ...es256, kid: 'test-es256' },
    RS256: { ...rs256, kid: 'test-rs256' },
  };

  const jwks = {
    keys: await Promise.all(
      Object.entries(keys).map(async ([alg, { publicKey, kid }]) => ({
        ...(await exportJWK(publicKey)),
        kid,
        alg,
        use: 'sig',
      })),
    ),
  };

  async function sign(claims = {}, { alg = 'ES256', kid, key, header = {} } = {}) {
    const now = Math.floor(Date.now() / 1000);
    const payload = Object.fromEntries(
      Object.entries({
        iss: TEST_ISSUER,
        aud: TEST_AUDIENCE,
        sub: '00000000-0000-4000-8000-000000000001',
        role: 'authenticated',
        iat: now,
        exp: now + 3600,
        ...claims,
      }).filter(([, value]) => value !== undefined),
    );
    return new SignJWT(payload)
      .setProtectedHeader({ alg, typ: 'JWT', kid: kid ?? keys[alg]?.kid, ...header })
      .sign(key ?? keys[alg].privateKey);
  }

  return { jwks, keySet: createLocalJWKSet(jwks), sign };
}

/** `{ authorization: 'Bearer <token>' }` for `app.inject`. */
export const bearer = (token) => ({ authorization: `Bearer ${token}` });
