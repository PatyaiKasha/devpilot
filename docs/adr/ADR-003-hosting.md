# ADR-003 — Hosting and deployment

**Status:** Accepted  
**Date:** 22 December 2026  
**Decided by:** project owner (issue #4)  
**Closes:** ROADMAP gate DG-6  
**Affects:** `03-BACKEND_ARCHITECTURE.md` §17–§18; issues #56 (deployment), #57 (backups) and #59 (release); production environment settings

## Context

Until S8, DevPilot runs only locally. Three parts need a host: PostgreSQL, the Fastify API and the Next.js web app. Sign-in already uses Supabase Auth (ADR-002).

The owner's requirements:

- no monthly cost;
- data stored in the EU;
- managed services, with no server to maintain.

Plan limits below were read from the providers' documentation on 22 December 2026 and can change.

## Decision

| Part | Host | Region |
|---|---|---|
| PostgreSQL and Auth | Supabase, Free plan, one project | Central EU (Frankfurt), `eu-central-1` |
| Web (`apps/web`) | Vercel, Hobby plan | static pages, served from Vercel's CDN |
| API (`apps/api`) | Vercel, Hobby plan, as a Vercel Function (Fastify) | Frankfurt, `fra1` |

Web and API are two Vercel projects of the same repository, so they are deployed independently.

**Fallback for the API: Render**, a free web service in Frankfurt. #56 starts with a trial deployment of the API to Vercel. If the API does not work there without giving up behaviour the contract or the tests require, it goes to Render. That needs no new decision, only a note in this ADR.

### Conditions

1. **The API is the only way to the data.** Supabase can expose tables of the `public` schema through its own Data API to anyone with the public anon key, which is in the web bundle, and our tables have no row-level security. The Data API is therefore turned off for the project before the first migration. #56 checks that a request with the anon key cannot read a table.
2. **The function region is set explicitly.** Vercel's default is Washington, D.C. (`iad1`).
3. **Connections.** The API on Vercel uses the Supabase shared pooler in transaction mode (`DATABASE_URL`). Migrations use the session-mode pooler (`DIRECT_URL`), because the direct connection of a Free project is IPv6 only. Transaction mode supports no named prepared statements or session state; the API's advisory locks are transaction-scoped, so they fit.
4. **Migrations** run as a separate release step (`prisma migrate deploy`), never when an API instance starts.
5. **Secrets** live in the hosts' settings. Preview deployments get no production database credentials.
6. **Client IP.** `TRUST_PROXY` is set for the chosen host and checked there.

## Options not chosen

- **Render as the first choice for the API.** A long-running process fits the code as it is, but a free service stops after 15 minutes without traffic, and the next request waits about one minute.
- **Neon for the database.** It has more free storage (1 GB), a 6-hour restore window and no weekly pause, but it adds a provider while sign-in stays on Supabase.
- **Fly.io, Railway.** According to third-party comparisons, neither has a permanent free plan for new accounts.
- **A VPS.** It costs money and has to be maintained.

## Consequences

- **The database can be paused.** Supabase pauses a Free project with low activity over 7 days. The owner restores it in the dashboard, for up to one year.
- **There are no automatic backups on the Free plan.** #57 provides them. The repository is public, so dumps must never be stored in it or in its workflow artifacts.
- **The database is limited to 500 MB.**
- **Vercel Hobby is for non-commercial, personal use.** Exceeding its limits suspends the service instead of costing money.
- **Rate limits are approximate.** Counters are kept per process, and Vercel can run several instances. This is acceptable for a single user; a shared store would be needed for strict limits.
- **Not verified yet:** the API has never run on Vercel. The trial in #56 covers startup, the Prisma client, the transaction pooler, `TRUST_PROXY` and the region.
- Moving elsewhere stays possible: the database is plain PostgreSQL and the API is a plain Node.js server.

## Sources

- Supabase: [pricing](https://supabase.com/pricing), [project pausing](https://supabase.com/docs/guides/platform/free-project-pausing), [regions](https://supabase.com/docs/guides/platform/regions), [backups](https://supabase.com/docs/guides/platform/backups), [connections](https://supabase.com/docs/guides/database/connecting-to-postgres), [securing the Data API](https://supabase.com/docs/guides/api/securing-your-api)
- Vercel: [Hobby plan](https://vercel.com/docs/plans/hobby), [function regions](https://vercel.com/docs/functions/configuring-functions/region), [Fastify](https://vercel.com/docs/frameworks/backend/fastify)
- Render: [free instances](https://render.com/docs/free), [regions](https://render.com/docs/regions)
- Neon: [plans](https://neon.com/docs/introduction/plans)
- [Comparison of free hosting tiers](https://flaviocopes.com/hosting-free-tiers/) (third party, September 2026)
