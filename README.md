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
