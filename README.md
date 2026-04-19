# CRM VinFast Việt Hùng

Internal CRM for VinFast electric motorcycle dealership (6 branches, ~30–50 users).

## Production URLs

- **Web App:** https://app.vinfastviethung.com
- **API:** https://api-crm.vinfastviethung.com
- **Fallback API:** https://crm-vfvh-api.victorluu99.workers.dev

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

## Scope of sub-plan 2

- Telegram Bot API client (`packages/telegram/`)
- Notification dispatch via `notification_log` with 3-attempt retry
- Lead assigned DM to Sale (when Sale has bound Telegram)
- Purchase celebration to CS group + CEO group
- Stale lead check: 24h no update → DM Sale + group CS (dedup per 24h)
- Hot lead check: 3d no activity → DM Sale + DM Admin + group CS (dedup per 24h)
- Daily/Weekly/Monthly reports via Cloudflare Cron Triggers
- Bind Telegram self-service (API + web page at /bind-telegram)
- 5 cron triggers configured in wrangler.toml

### Production deploy

```bash
# Build + deploy API (Worker)
cd apps/api
CLOUDFLARE_ACCOUNT_ID=fa2d121bef68dce48efd907dcc068dfb npx wrangler deploy

# Build + deploy Web (Pages)
cd apps/web
VITE_API_URL=https://api-crm.vinfastviethung.com/api/v1 npx vite build
CLOUDFLARE_ACCOUNT_ID=fa2d121bef68dce48efd907dcc068dfb npx wrangler pages deploy dist --project-name crm-vfvh --commit-dirty=true
```

### Telegram setup

1. Create a bot via [@BotFather](https://t.me/BotFather)
2. Set `TELEGRAM_BOT_TOKEN` via `wrangler secret put TELEGRAM_BOT_TOKEN`
3. Generate a random secret and store it:
   ```
   wrangler secret put TELEGRAM_WEBHOOK_SECRET
   ```
4. Register the webhook and set bot commands using the deployment script:
   ```
   TELEGRAM_BOT_TOKEN=<bot-token> \
   WEBHOOK_URL=https://api-crm.vinfastviethung.com/api/v1/telegram/webhook \
   SECRET=<same-secret-from-step-3> \
   pnpm --filter @crm/api telegram:setup
   ```
5. Verify by sending `/start` to the bot in Telegram — should get chatId reply.
6. Create 1 supergroup with Topics → set Group ID + Topic IDs per branch in CRM admin
7. Set `ceo_group_chat_id` in CRM Settings page
8. Users bind their chat ID at `/bind-telegram` (or send `/start` to bot)

## Scope of sub-plan 3

- Reports API: dashboard, sales-performance, leaderboard, follow-up-needed, stale-leads
- 4 role-based dashboard home pages (CEO, Admin, Marketing, Sale)
- Leaderboard page with podium + ranked table
- Follow-up needed page with 5-tab categorization
- Updated sidebar navigation per role

## Scope of sub-plan 4

- Catalog API: GET /lead-sources, GET /vehicle-models, GET/PATCH /settings
- Admin pages: user management, branch management, system settings
- Web hooks now fetch from API (replaced hardcoded static lists)
- Sidebar: admin section visible to super_admin + admin
