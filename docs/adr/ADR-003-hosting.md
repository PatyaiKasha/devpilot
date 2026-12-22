# ADR-003 — Local hosting on the owner's computer

**Status:** Accepted  
**Date:** 22 December 2026  
**Decided by:** project owner (issue #4)  
**Closes:** ROADMAP gate DG-6  
**Amends:** ADR-002 (which adapter production may use)  
**Affects:** `03-BACKEND_ARCHITECTURE.md` §10 and §18; `apps/api/src/auth/`; `apps/api/src/config/`; issues #56 (installation), #57 (backups) and #59 (release)

## Context

DevPilot is a personal workspace with one user. The owner wants no monthly cost and nothing to maintain on a remote server, and uses DevPilot on one computer only.

ADR-002 requires Supabase Auth in production. That was written for an API reachable from the internet. On one computer it would add a cloud account and an internet connection to sign in, and protect little: whoever uses the owner's system account can already read the database.

## Decision

**DevPilot runs on the owner's computer only, without sign-in.**

- **PostgreSQL** runs in the local container of `compose.yaml`, published on `127.0.0.1` only. Real data lives in its own database, separate from the development and `_test` ones.
- **API and web** run as production builds on the same computer and listen on `127.0.0.1` only. The app opens at `http://localhost:3000`.
- **Access control** is the computer's own user account. There is no access from other devices.
- **A `local` auth adapter** is added for this mode: every request is one fixed actor, whose UUID is the `owner_id` of all records. Owner scoping of queries stays as it is (D-013).
- **The Supabase adapter and the web sign-in stay** in the code, tested, for a possible internet deployment. Such a deployment still requires them.

### Conditions

1. **Never reachable without sign-in.** The API refuses to start with the `local` adapter unless `API_HOST` is a loopback address. The adapter must be chosen explicitly (`AUTH_ADAPTER=local`); the production default stays `supabase`. The `dev` adapter stays limited to development and test.
2. **Other websites cannot use the API.** Any page open in the browser can send requests to `localhost`, and without a token nothing else would stop them. With the `local` adapter the API refuses a request whose `Host` is not a loopback name (DNS rebinding) or whose `Origin` is present and not in `WEB_ORIGIN` (cross-site writes, which CORS alone does not block).
3. **Origins.** Production accepts `http` in `WEB_ORIGIN` for loopback origins only; every other origin still needs `https`.
4. **Migrations** run as a separate step of installing or updating (`prisma migrate deploy`), after a backup, never when the API starts.
5. **Backups** are required before real data is entered (#57).

## Options not chosen

- **Supabase and Vercel, free plans.** Accepted first and replaced by the owner on the same day. They would give access from other devices, but the free database is paused after a week of low activity and has no automatic backups, and the API would need changes and checks to run as a function.
- **Local hosting with Supabase sign-in.** Needs a cloud account and an internet connection to protect an app that only one computer can reach.
- **Access from the home network.** Needs sign-in and HTTPS. Not needed now.

## Consequences

- No cost, no plan limits, and the app works offline.
- **The only copy of the data is on one disk.** #57 provides automatic dumps and a tested restore. A copy outside this computer is needed to survive a disk failure. The repository is public, so dumps are never stored in it.
- DevPilot is available only while the computer and its services are running.
- #56 implements the `local` adapter and the conditions above, and an installation that starts with one command. There is no cloud deployment pipeline. In the same change it clarifies contract §3 and §11, which today require a Bearer token on every request (contract §15; no schema change).
- Moving to the internet later needs a new decision on hosting, the `supabase` adapter, and a change of `owner_id` from the local actor to the Supabase user ID.
