# CRM VinFast Việt Hùng

Internal CRM for VinFast electric motorcycle dealership (6 branches, ~30–50 users).

See [`docs/superpowers/specs/2026-04-10-crm-vfvh-mvp-design.md`](docs/superpowers/specs/2026-04-10-crm-vfvh-mvp-design.md) for the full design spec.

## Stack

- Cloudflare Workers + Hono (API)
- Cloudflare D1 (database)
- Cloudflare Pages + React + Vite (frontend)
- Drizzle ORM · Zod · Tailwind · shadcn/ui · Vitest · Playwright

## Quick start

```bash
nvm use
pnpm install
pnpm db:generate
pnpm db:migrate:local
pnpm db:seed:local
pnpm dev
```

API: http://localhost:8787 · Web: http://localhost:5173

Default login: `ceo` / `ChangeMe123` (forced password change on first login)

## Monorepo

- `apps/api` — Cloudflare Worker (Hono)
- `apps/web` — React + Vite SPA
- `packages/shared` — Zod schemas + enums shared between api and web
- `packages/db` — Drizzle schema + migrations
- `e2e` — Playwright tests

## Verified workflow (as of sub-plan 1)

```bash
# 1. Install dependencies
nvm use
pnpm install

# 2. Generate Drizzle migrations (once; or when schema changes)
pnpm db:generate

# 3. (One-time) provision local D1 binding via wrangler:
cd apps/api
wrangler d1 create crm_vfvh
# copy the printed database_id into wrangler.toml

# 4. Create local dev secrets file
cp apps/api/.dev.vars.example apps/api/.dev.vars
# then edit apps/api/.dev.vars and set a strong JWT_SECRET

# 5. Apply migrations to local D1 and seed minimal data
pnpm --filter @crm/api db:migrate:local
pnpm --filter @crm/api db:seed:local

# 6. Run both dev servers
pnpm dev
# → API  http://localhost:8787/api/v1/health
# → Web  http://localhost:5173

# 7. Log in with `ceo` / `ChangeMe123` — you'll be forced to change password on first login.

# 8. Test everything
pnpm test
pnpm --filter @crm/e2e test
```

## Scope of sub-plan 1

- Foundation (monorepo, lint, format, typecheck, tests)
- Data model for all 11 tables (schema lives in D1 from day one, even if some tables only used in sub-plan 2+)
- Auth (username/password, JWT cookie, forced first-login change)
- Users + Branches + Customers + Leads modules
- Web UI: login, change password, lead list, lead detail drawer, create lead, status change, close purchase

See [`docs/superpowers/plans/2026-04-10-subplan1-foundation-core-lead-pipeline.md`](docs/superpowers/plans/2026-04-10-subplan1-foundation-core-lead-pipeline.md) for the full task breakdown.

Sub-plans 2–4 (notifications, dashboards, deploy) are written after this sub-plan ships.
