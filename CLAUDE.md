# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

CRM VinFast Việt Hùng — internal dealership CRM for 6 branches, ~30-50 users. Built on Cloudflare Workers + D1 (SQLite) with a React SPA frontend. Vietnamese UI throughout.

## Commands

### Development
```bash
pnpm dev              # Start API (port 8787) + Web (port 5173) in parallel
pnpm db:generate      # Generate Drizzle migrations after schema changes
pnpm db:migrate:local # Apply migrations to local D1
pnpm db:seed:local    # Seed local DB (creates ceo/ChangeMe123 super_admin)
```

### Quality
```bash
pnpm lint             # ESLint across all packages
pnpm typecheck        # TypeScript checking across all packages
pnpm format           # Prettier (100 char width, 2 spaces, trailing commas)
pnpm format:check     # Check formatting without fixing
```

### Testing
```bash
pnpm test                           # All unit/integration tests (excludes e2e)
pnpm --filter @crm/api test:watch   # Watch mode for API tests
pnpm --filter @crm/web test:watch   # Watch mode for Web tests
pnpm --filter @crm/e2e test         # Playwright e2e (auto-starts dev servers)
pnpm --filter @crm/e2e test:ui      # Playwright UI mode
```

API integration tests use Miniflare with real D1 — no mocks. Test helpers: `setupTestApp()` applies migrations, seeds via `seedTest()`, returns app/env/seeds.

## Architecture

### Monorepo (pnpm workspaces)
- **`apps/api`** — Hono on Cloudflare Workers. Modules: auth, branches, users, customers, leads, reports, catalog, notifications. Each module has `routes.ts`, `repo.ts`, `service.ts`, and optionally `access.ts`/`types.ts`.
- **`apps/web`** — React 18 + Vite + TanStack Router + TanStack Query + Tailwind + shadcn/ui. Auth via context, API calls via `src/lib/api.ts` (`apiFetch` handles cookies/errors).
- **`packages/db`** — Drizzle ORM schema & migrations (SQLite/D1). 11 tables, all IDs are ULIDs, timestamps are ms-epoch integers.
- **`packages/shared`** — Zod schemas & enums shared between API and web.
- **`packages/telegram`** — Telegram Bot API client.
- **`e2e`** — Playwright tests.

### Auth
JWT (HS256) in HttpOnly cookies. Password hashing via PBKDF2-SHA256 (Web Crypto API). First login forces password change (`mustChangePassword` flag).

### Roles
`super_admin`, `admin`, `marketing`, `sale` — role-based access enforced in API `access.ts` files and web route guards.

### Data Flow
Lead pipeline: `uncontacted → contacted → test_drive → negotiation → deposited → purchased/lost`. Leads belong to branches, assigned to sale users, with activity audit trail.

### Scheduled Jobs (Cloudflare Cron)
5 cron triggers in `wrangler.toml`: notification dispatch (5min), stale/hot lead checks (15min), daily/weekly/monthly reports.

### Error Handling
API uses `AppError` class caught by `errorHandler` middleware. Web uses `ApiError` class in `api.ts`.

## Key Conventions

- All database IDs use ULIDs (via `@crm/shared` ulid helper)
- API responses follow `{ data }` or `{ error, code, details }` shape
- Web proxy: Vite proxies `/api` to `http://localhost:8787` in dev
- Schema changes: edit `packages/db/src/schema.ts` → `pnpm db:generate` → `pnpm db:migrate:local`
- Shared types/schemas go in `packages/shared`, not duplicated between API and web

## Workflow

- **Do not run the test suite by default.** Skip `pnpm test` / vitest to save time and tokens — rely on `pnpm typecheck` (and `pnpm lint` when relevant) to validate changes. Only run tests when the user explicitly asks. Still write/update tests alongside code changes; just don't execute them as part of the normal loop.

## Branching & Deploy

- **Always commit and deploy when a task is complete.** After typecheck/lint pass, commit on `main` and run `pnpm run deploy:api` (API changes), `pnpm run deploy:web` (web changes), or `deploy:all` (both) without asking. What matters is production working correctly, not commit hygiene.
- If parallel sessions have overlapping uncommitted changes in the same files, either stop or commit the other session's changes together — clean commit separation is not important.
- **Always work on `main`.** Do feature work directly on `main` and merge any branch back into `main` before deploying — never leave work stranded on a side branch.
- Cloudflare Pages publishes the **production** site only from `main`; running `deploy:web` while on another branch publishes to a **preview** URL (e.g. `feat-xyz.crm-vfvh.pages.dev`), not the live site. Deploy must run from `main`.
- After a schema change, apply the new migration to **remote** D1 (`wrangler d1 migrations apply crm_vfvh --remote`) before/with the deploy, or the deployed worker breaks on the missing column.
