# ADR-002 — Authentication adapter and owner scoping

**Status:** Accepted  
**Date:** 17 December 2026  
**Decided by:** project owner (issues #3 and #5)  
**Closes:** ROADMAP gates DG-5 and DG-7  
**Amended by:** ADR-003 (22 December 2026): a local installation that listens only on loopback addresses runs without sign-in, with a `local` adapter  
**Affects:** `04-API_CONTRACTS.md` §2 (headers), §11; `03-BACKEND_ARCHITECTURE.md` §10; `apps/api/src/auth/`; `apps/web` sign-in; `.env.example`

## Context

Since S0 the API has authenticated every `/api/v1` request through an adapter (`apps/api/src/auth/auth-adapter.js`). Only the development adapter exists. It returns a fixed actor from `DEV_AUTH_ACTOR_ID`, and the API refuses to start in production because no real adapter exists. Every service already scopes its queries by `actor.id`, which is stored as `owner_id` (a UUID) on every business table.

Two questions were open:

- **DG-5:** which adapter authenticates real requests. The proposed default was Supabase Auth, verified on the server.
- **DG-7:** single user or multiple accounts at launch, and therefore what `owner_id` holds (the auth subject or a workspace ID) and whether signup exists. The proposed default was a single user.

The contract (§11) already describes the MVP as a protected single-user workspace with no public signup and no multi-tenant administration.

## Decision

### DG-5: Supabase Auth, verified on the server

- **Identity provider:** Supabase Auth. The web app signs in with the Supabase JS client. The API never handles passwords and does not call Supabase on each request.
- **Transport:** the web app sends the Supabase access token as `Authorization: Bearer <token>` on every API call. The API sets no session cookie, so CSRF protection is not needed.
- **Verification:** a new `supabase` auth adapter verifies the JWT locally against the project's JWKS (asymmetric signing keys, cached with the usual key rotation). It checks the signature, `iss` (`AUTH_ISSUER_URL`), `aud` (`AUTH_AUDIENCE`, `authenticated` for Supabase), `exp` and `nbf`, and requires `sub` to be a UUID. Shared-secret (HS256) verification is not used.
- **Result:** a valid token yields `createActor(sub)`. A missing, malformed, expired or otherwise invalid token yields `null`, so `auth-plugin.js` answers `401 UNAUTHORIZED` as it does today. The response never says which check failed.
- **Adapter selection:** production always uses the `supabase` adapter and refuses to start without `AUTH_ISSUER_URL` and `AUTH_AUDIENCE`. The development adapter stays available only in development and test, as now. Production still cannot select it.
- **Web:** a sign-in page and a guard around the app shell. A `401` from the API clears the session and returns to sign-in. Token refresh is left to the Supabase client.

### DG-7: single user at launch, `owner_id` = auth subject

- **One account.** Signup is disabled in the Supabase project. The owner creates the single account in the Supabase dashboard. The app has no signup, invite or account-management screens (contract §11).
- **`owner_id` holds the Supabase user ID** (the JWT `sub`), not a workspace ID. There is no workspace table.
- **Scoping stays strict.** Every query keeps its `owner_id` filter, so a record of another subject behaves exactly like a missing one (`404`, or the documented reference error). If a second account ever appears, it sees an empty workspace and nothing else.
- **No allowlist** of subjects in the API. Disabled signup is the access control. Owner scoping makes a stray account harmless.
- **Data ownership:** a production database starts empty. Seeding it (`pnpm db:seed`) needs `SEED_OWNER_ID` set to the owner's Supabase user ID. Development and test keep `DEV_AUTH_ACTOR_ID`.

## Options not chosen

- **Deployment-level protection only** (basic auth or an access proxy in front of the app, with a fixed actor). This is simpler, but the actor would be a constant, which leaves `owner_id` meaningless, and it ties the app to one host before DG-6 is decided.
- **Workspace ID in `owner_id`.** This only helps with sharing between accounts, and collaboration is outside the MVP. It can be introduced later with a data migration from subject IDs to workspace IDs.
- **Verifying through the Supabase API on every request** (`auth.getUser`). This adds a network call to every request, and local JWKS verification is enough for access tokens.

## Consequences

- #54 (S8) implements the `supabase` adapter, the web sign-in and the tests: `401` without a token or with an invalid, expired or wrong-audience token, and a cross-owner `404` with a second subject. In the same change it names the adapter and the `Authorization: Bearer` transport in contract §2 and §11. That is a documentation clarification with no schema change.
- No schema or migration change: `owner_id` is already a UUID on every business table.
- `.env.example` already has `AUTH_ISSUER_URL` and `AUTH_AUDIENCE`. The web app needs the public Supabase URL and anon key (`NEXT_PUBLIC_…`). The service-role key is not used by the app.
- DG-6 (hosting) was open when this was decided; see ADR-003. Supabase Auth does not require the database to be on Supabase.
- Moving to multiple accounts later needs signup screens and a review of the contract (§11). The data model stays the same.
