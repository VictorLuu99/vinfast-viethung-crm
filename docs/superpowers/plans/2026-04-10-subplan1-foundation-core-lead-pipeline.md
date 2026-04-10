# Sub-plan 1: Foundation + Core Lead Pipeline — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Deliver a locally-runnable CRM web app where SuperAdmin creates users, Marketing creates leads (with duplicate warning), Sales login, accept leads, update status, add notes, and close purchases — all persisted to Cloudflare D1 local. No Telegram notifications, no dashboards, no production deploy yet (those come in Sub-plans 2–4).

**Architecture:** Cloudflare-targeted monorepo with a single Hono Worker (API) and a React+Vite SPA (Pages), sharing Zod schemas and Drizzle schema through pnpm workspaces. Module isolation: every API domain lives in `apps/api/src/modules/<name>/` with `routes.ts`, `service.ts`, `repo.ts`, `access.ts`, `schemas.ts`. Auth uses JWT in httpOnly cookie with PBKDF2-SHA256 password hashing via Web Crypto API. RBAC is enforced in 3 layers (route decorator, service access check, repo query scoping).

**Tech Stack:** pnpm workspaces · TypeScript strict · Hono · Drizzle ORM · Cloudflare D1 (local via Miniflare) · Zod · React 18 · Vite · Tailwind · shadcn/ui · TanStack Router · TanStack Query · Vitest · Miniflare · Playwright · ESLint · Prettier.

**Spec reference:** [`docs/superpowers/specs/2026-04-10-crm-vfvh-mvp-design.md`](../specs/2026-04-10-crm-vfvh-mvp-design.md)

**Out of scope (deferred to later sub-plans):**
- Sub-plan 2: Telegram notifications, `notification_log`, stale/hot cron, dispatch cron, Telegram bind UI
- Sub-plan 3: Reports API, 4 dashboard UI, Leaderboard, Follow-up, cron daily/weekly/monthly reports
- Sub-plan 4: Excel import, admin pages (user mgmt UI full, branch mgmt UI, settings UI), CI/CD, staging, prod deploy, historical data migration

**Definition of Done for this sub-plan:**
- [ ] `pnpm dev` at repo root starts BOTH the Worker (Miniflare on :8787) AND the Vite dev server (:5173) concurrently
- [ ] Migrations applied to local D1; minimal seed loaded (6 branches, 9 lead sources, 10 vehicle models, 1 super_admin `ceo`/`ChangeMe123`)
- [ ] Super_admin can log in at `http://localhost:5173/login` with `ceo` / `ChangeMe123` → forced change-password → dashboard placeholder
- [ ] Super_admin can create a marketing user + admin user + sale user via API (UI for user mgmt is deferred)
- [ ] Marketing user can log in, go to Leads page, click `+ Thêm lead`, enter phone `0985880986` → see duplicate warning when retyping same phone (seed with one existing customer), create lead, assign to a sale
- [ ] Sale can log in, see only their own leads, open one, click `Tiếp nhận` → status `uncontacted` → `new`, add a note, change status to `visited`, then click `Chốt xe` → fill purchase form → lead becomes `purchased`
- [ ] All API routes enforce RBAC (Sale cannot read other Sale's leads; Marketing cannot change status; Admin CS1 cannot edit CS2 leads)
- [ ] `pnpm test` runs unit + integration tests across all packages, all green
- [ ] One Playwright e2e test `login-to-close-purchase.spec.ts` walks the full happy path against locally-running dev servers, passes
- [ ] Repo tagged `v0.1.0-subplan1`

---

## File Structure (created by this plan)

```
crm-vfvh/
├── package.json                     # monorepo root, scripts
├── pnpm-workspace.yaml
├── tsconfig.base.json
├── .gitignore
├── .editorconfig
├── .prettierrc.json
├── .eslintrc.cjs
├── .nvmrc                            # node 20
├── README.md
├── apps/
│   ├── api/
│   │   ├── package.json
│   │   ├── tsconfig.json
│   │   ├── wrangler.toml
│   │   ├── vitest.config.ts
│   │   └── src/
│   │       ├── index.ts              # Worker entry, Hono app composition
│   │       ├── env.ts                # CloudflareBindings type
│   │       ├── app.ts                # Hono app factory (for tests + prod)
│   │       ├── lib/
│   │       │   ├── db.ts             # Drizzle client factory from D1 binding
│   │       │   ├── jwt.ts            # sign/verify HS256 via Web Crypto
│   │       │   ├── password.ts       # PBKDF2-SHA256 hash/verify
│   │       │   ├── ulid.ts           # re-export from shared
│   │       │   ├── errors.ts         # AppError + subclasses
│   │       │   └── time.ts           # now() helpers, ms constants
│   │       ├── middleware/
│   │       │   ├── errorHandler.ts
│   │       │   ├── requireAuth.ts
│   │       │   ├── requireRole.ts
│   │       │   └── logger.ts
│   │       ├── modules/
│   │       │   ├── auth/
│   │       │   │   ├── routes.ts
│   │       │   │   ├── service.ts
│   │       │   │   └── repo.ts
│   │       │   ├── users/
│   │       │   │   ├── routes.ts
│   │       │   │   ├── service.ts
│   │       │   │   ├── repo.ts
│   │       │   │   └── access.ts
│   │       │   ├── branches/
│   │       │   │   ├── routes.ts
│   │       │   │   ├── service.ts
│   │       │   │   └── repo.ts
│   │       │   ├── customers/
│   │       │   │   ├── routes.ts
│   │       │   │   ├── service.ts
│   │       │   │   └── repo.ts
│   │       │   └── leads/
│   │       │       ├── routes.ts
│   │       │       ├── service.ts
│   │       │       ├── repo.ts
│   │       │       ├── access.ts
│   │       │       └── events.ts     # stub emitters (filled in sub-plan 2)
│   │       └── __tests__/
│   │           ├── helpers/
│   │           │   ├── testApp.ts    # create test Hono app + test D1
│   │           │   ├── fixtures.ts
│   │           │   └── cookie.ts
│   │           ├── unit/
│   │           │   ├── password.test.ts
│   │           │   ├── jwt.test.ts
│   │           │   ├── phone.test.ts
│   │           │   └── leads.access.test.ts
│   │           └── integration/
│   │               ├── auth.test.ts
│   │               ├── users.test.ts
│   │               ├── branches.test.ts
│   │               ├── customers.test.ts
│   │               └── leads.test.ts
│   └── web/
│       ├── package.json
│       ├── tsconfig.json
│       ├── vite.config.ts
│       ├── tailwind.config.ts
│       ├── postcss.config.cjs
│       ├── index.html
│       ├── components.json           # shadcn config
│       └── src/
│           ├── main.tsx
│           ├── router.tsx
│           ├── env.ts                # VITE_API_URL
│           ├── styles/globals.css
│           ├── lib/
│           │   ├── api.ts            # typed fetch client
│           │   ├── queryClient.ts
│           │   └── utils.ts          # cn() etc.
│           ├── contexts/
│           │   └── AuthContext.tsx
│           ├── hooks/
│           │   ├── useAuth.ts
│           │   ├── useLeads.ts
│           │   └── useSales.ts
│           ├── components/
│           │   ├── ui/               # shadcn-generated
│           │   ├── layout/
│           │   │   ├── AppShell.tsx
│           │   │   ├── TopBar.tsx
│           │   │   └── Sidebar.tsx
│           │   ├── auth/
│           │   │   └── ProtectedRoute.tsx
│           │   └── leads/
│           │       ├── LeadList.tsx
│           │       ├── LeadRow.tsx
│           │       ├── LeadFilters.tsx
│           │       ├── LeadDetailDrawer.tsx
│           │       ├── CreateLeadDialog.tsx
│           │       ├── SaleSelect.tsx
│           │       ├── StatusChangePopover.tsx
│           │       ├── ClosePurchaseDialog.tsx
│           │       ├── AddNoteDialog.tsx
│           │       └── ActivityTimeline.tsx
│           └── pages/
│               ├── LoginPage.tsx
│               ├── ChangePasswordPage.tsx
│               ├── LeadsPage.tsx
│               └── PlaceholderHomePage.tsx
├── packages/
│   ├── shared/
│   │   ├── package.json
│   │   ├── tsconfig.json
│   │   └── src/
│   │       ├── index.ts
│   │       ├── enums.ts              # ROLE, LEAD_STATUS, PRIORITY, PAYMENT_METHOD
│   │       ├── utils/
│   │       │   ├── phone.ts
│   │       │   └── ulid.ts
│   │       └── schemas/
│   │           ├── common.ts         # pagination, id, phone
│   │           ├── auth.ts
│   │           ├── user.ts
│   │           ├── branch.ts
│   │           ├── customer.ts
│   │           ├── lead.ts
│   │           └── purchase.ts
│   └── db/
│       ├── package.json
│       ├── tsconfig.json
│       ├── drizzle.config.ts
│       └── src/
│           ├── index.ts
│           ├── schema.ts              # all 11 tables + indexes
│           ├── migrations/            # drizzle-kit generated
│           └── seeds/
│               ├── minimal.ts         # for local dev first-run
│               └── test.ts            # for integration/e2e tests
├── e2e/
│   ├── package.json
│   ├── playwright.config.ts
│   └── tests/
│       └── login-to-close-purchase.spec.ts
└── docs/
    └── superpowers/                   # existing
```

**Why this shape:**
- `packages/shared` is the ONLY place Zod schemas live. Both API (validation) and Web (forms) import from here. Prevents schema drift.
- `packages/db` owns the Drizzle schema + migrations so both the API and any future scripts/cron jobs (sub-plans 2–4) share one source of truth.
- `apps/api/src/modules/<name>` keeps the 5 domains isolated. A task touching "leads" only ever opens files under `modules/leads/` plus shared schemas.
- `apps/api/src/__tests__` is a sibling of `src` (not inside each module) so Vitest can have one unified config, and integration tests can cross module boundaries naturally.
- `apps/web/src/components/leads/` groups all lead-related UI so one task can own a coherent slice.
- `e2e/` is its own package so Playwright deps don't pollute the API/Web packages.

---

## Phase 0 — Repo Bootstrap (tasks 0.1–0.10)

Goal: empty directory → pnpm monorepo with lint/format/typecheck wiring, first commit.

### Task 0.1: Create root package.json

**Files:**
- Create: `package.json`

- [ ] **Step 1: Create the file**

```json
{
  "name": "crm-vfvh",
  "version": "0.1.0",
  "private": true,
  "packageManager": "pnpm@9.12.0",
  "engines": { "node": ">=20.10.0" },
  "scripts": {
    "lint": "pnpm -r lint",
    "typecheck": "pnpm -r typecheck",
    "test": "pnpm -r test",
    "build": "pnpm -r build",
    "dev": "pnpm --parallel --filter=@crm/api --filter=@crm/web dev",
    "db:generate": "pnpm --filter @crm/db generate",
    "db:migrate:local": "pnpm --filter @crm/api db:migrate:local",
    "db:seed:local": "pnpm --filter @crm/api db:seed:local",
    "format": "prettier --write .",
    "format:check": "prettier --check ."
  },
  "devDependencies": {
    "prettier": "3.3.3",
    "typescript": "5.6.2"
  }
}
```

- [ ] **Step 2: Commit**

Cannot commit until git is init'd — defer to Task 0.10.

### Task 0.2: Create pnpm workspace config

**Files:**
- Create: `pnpm-workspace.yaml`

- [ ] **Step 1:**

```yaml
packages:
  - "apps/*"
  - "packages/*"
  - "e2e"
```

### Task 0.3: Create root tsconfig.base.json

**Files:**
- Create: `tsconfig.base.json`

- [ ] **Step 1:**

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "lib": ["ES2022", "DOM"],
    "strict": true,
    "noUncheckedIndexedAccess": true,
    "noImplicitOverride": true,
    "noFallthroughCasesInSwitch": true,
    "exactOptionalPropertyTypes": false,
    "forceConsistentCasingInFileNames": true,
    "skipLibCheck": true,
    "esModuleInterop": true,
    "resolveJsonModule": true,
    "isolatedModules": true,
    "verbatimModuleSyntax": true,
    "declaration": true,
    "sourceMap": true
  }
}
```

### Task 0.4: Create .gitignore

**Files:**
- Create: `.gitignore`

- [ ] **Step 1:**

```
node_modules/
dist/
build/
.wrangler/
.mf/
.cache/
*.log
.DS_Store
coverage/
.env
.env.local
.env.*.local
.vite/
playwright-report/
test-results/
.turbo/
```

### Task 0.5: Create .editorconfig + .nvmrc

**Files:**
- Create: `.editorconfig`
- Create: `.nvmrc`

- [ ] **Step 1: .editorconfig**

```ini
root = true

[*]
charset = utf-8
end_of_line = lf
indent_style = space
indent_size = 2
insert_final_newline = true
trim_trailing_whitespace = true

[*.md]
trim_trailing_whitespace = false
```

- [ ] **Step 2: .nvmrc**

```
20.10.0
```

### Task 0.6: Create Prettier config

**Files:**
- Create: `.prettierrc.json`
- Create: `.prettierignore`

- [ ] **Step 1: .prettierrc.json**

```json
{
  "semi": true,
  "singleQuote": true,
  "trailingComma": "all",
  "printWidth": 100,
  "tabWidth": 2,
  "arrowParens": "always",
  "bracketSpacing": true
}
```

- [ ] **Step 2: .prettierignore**

```
node_modules/
dist/
build/
.wrangler/
coverage/
pnpm-lock.yaml
packages/db/src/migrations/
```

### Task 0.7: Create ESLint config

**Files:**
- Create: `.eslintrc.cjs`

- [ ] **Step 1:**

```js
/** @type {import('eslint').Linter.Config} */
module.exports = {
  root: true,
  parser: '@typescript-eslint/parser',
  parserOptions: { ecmaVersion: 2022, sourceType: 'module' },
  plugins: ['@typescript-eslint'],
  extends: ['eslint:recommended', 'plugin:@typescript-eslint/recommended'],
  env: { node: true, browser: true, es2022: true },
  rules: {
    '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
    '@typescript-eslint/consistent-type-imports': ['error', { prefer: 'type-imports' }],
    'no-console': ['warn', { allow: ['warn', 'error'] }],
  },
  ignorePatterns: ['node_modules/', 'dist/', '.wrangler/', 'packages/db/src/migrations/'],
};
```

### Task 0.8: Create README.md placeholder

**Files:**
- Create: `README.md`

- [ ] **Step 1:**

```markdown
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
```

### Task 0.9: Install root devDependencies

**Files:**
- Modify: `package.json` (already has devDeps listed in Task 0.1)
- Create: `pnpm-lock.yaml` (auto)

- [ ] **Step 1: Install**

Run: `pnpm install`

Expected output: `Progress: resolved ... Done`. Creates `node_modules/` and `pnpm-lock.yaml`.

- [ ] **Step 2: Verify Prettier works**

Run: `pnpm format:check`

Expected: `All matched files use Prettier code style!` (or empty output, exit 0).

### Task 0.10: Git init + first commit

**Files:**
- Create: `.git/`

- [ ] **Step 1: Init git**

Run: `git init -b main`

Expected: `Initialized empty Git repository in ...`

- [ ] **Step 2: Stage and commit**

Run:
```bash
git add .gitignore .editorconfig .nvmrc .prettierrc.json .prettierignore .eslintrc.cjs package.json pnpm-workspace.yaml pnpm-lock.yaml tsconfig.base.json README.md docs/
git commit -m "chore: bootstrap pnpm monorepo with lint/format/typecheck config"
```

Expected: `[main (root-commit) <hash>] chore: bootstrap pnpm monorepo ...`

---

## Phase 1 — Shared Package (tasks 1.1–1.12)

Goal: `packages/shared` holds all enums + Zod schemas + phone normalization. Consumed by both `apps/api` and `apps/web`. TDD for phone normalization (high edge-case risk).

### Task 1.1: Create shared package skeleton

**Files:**
- Create: `packages/shared/package.json`
- Create: `packages/shared/tsconfig.json`
- Create: `packages/shared/src/index.ts`

- [ ] **Step 1: package.json**

```json
{
  "name": "@crm/shared",
  "version": "0.1.0",
  "private": true,
  "type": "module",
  "main": "./src/index.ts",
  "types": "./src/index.ts",
  "exports": {
    ".": "./src/index.ts",
    "./enums": "./src/enums.ts",
    "./schemas": "./src/schemas/index.ts",
    "./utils/phone": "./src/utils/phone.ts",
    "./utils/ulid": "./src/utils/ulid.ts"
  },
  "scripts": {
    "typecheck": "tsc --noEmit",
    "test": "vitest run",
    "test:watch": "vitest",
    "lint": "eslint src --ext .ts"
  },
  "dependencies": {
    "zod": "3.23.8",
    "ulid": "2.3.0"
  },
  "devDependencies": {
    "vitest": "2.1.2",
    "@typescript-eslint/parser": "8.8.0",
    "@typescript-eslint/eslint-plugin": "8.8.0",
    "eslint": "8.57.1"
  }
}
```

- [ ] **Step 2: tsconfig.json**

```json
{
  "extends": "../../tsconfig.base.json",
  "compilerOptions": {
    "rootDir": "./src",
    "outDir": "./dist",
    "composite": false,
    "noEmit": true
  },
  "include": ["src/**/*"],
  "exclude": ["node_modules", "dist"]
}
```

- [ ] **Step 3: src/index.ts placeholder**

```ts
export * from './enums.js';
export * from './schemas/index.js';
export { normalizePhone } from './utils/phone.js';
export { newId } from './utils/ulid.js';
```

- [ ] **Step 4: Install**

Run: `pnpm install`

- [ ] **Step 5: Commit — skeleton only, rest in later tasks.**

Will fail typecheck until files referenced in index.ts exist. Skip typecheck; just commit what we have.

```bash
git add packages/shared/
git commit -m "chore(shared): scaffold package"
```

### Task 1.2: Create enums

**Files:**
- Create: `packages/shared/src/enums.ts`

- [ ] **Step 1:**

```ts
export const ROLES = ['super_admin', 'admin', 'marketing', 'sale'] as const;
export type Role = (typeof ROLES)[number];

// 12 persisted statuses + 'stale' is computed only, not stored.
export const LEAD_STATUSES = [
  'uncontacted',
  'new',
  'no_answer',
  'considering',
  'visited',
  'closing',
  'installment',
  'deposit',
  'waiting_stock',
  'purchased',
  'lost',
] as const;
export type LeadStatus = (typeof LEAD_STATUSES)[number];

export const TERMINAL_STATUSES: readonly LeadStatus[] = ['purchased', 'lost'] as const;

/** Hot-3d cron excludes these in-progress statuses so it does not escalate deals already moving. */
export const HOT_EXCLUDED_STATUSES: readonly LeadStatus[] = [
  'purchased',
  'lost',
  'closing',
  'deposit',
  'installment',
] as const;

export const PRIORITIES = ['hot', 'warm', 'cold'] as const;
export type Priority = (typeof PRIORITIES)[number];

export const PAYMENT_METHODS = ['cash', 'installment'] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const ACTIVITY_TYPES = [
  'created',
  'assigned',
  'accepted',
  'status_changed',
  'priority_changed',
  'sale_note_added',
  'admin_note_added',
  'reassigned',
  'merged',
  'telegram_sent',
] as const;
export type ActivityType = (typeof ACTIVITY_TYPES)[number];

export const LEAD_SOURCE_IDS = [
  'fb_ads',
  'comment_fb',
  'inbox_fb',
  'zalo',
  'call_in',
  'website',
  'referral',
  'tiktok',
  'event',
  'old_customer',
  'carry_over',
] as const;
```

- [ ] **Step 2: Verify**

Run: `pnpm --filter @crm/shared typecheck`

Expected: no output, exit 0.

### Task 1.3: TDD — phone normalization (write failing test)

**Files:**
- Create: `packages/shared/src/utils/phone.test.ts`

- [ ] **Step 1: Create failing test**

```ts
import { describe, it, expect } from 'vitest';
import { normalizePhone } from './phone.js';

describe('normalizePhone', () => {
  it('converts 0xxxxxxxxx to +84xxxxxxxxx', () => {
    expect(normalizePhone('0985880986')).toBe('+84985880986');
  });

  it('strips spaces, dashes, and parentheses', () => {
    expect(normalizePhone('098 588 0986')).toBe('+84985880986');
    expect(normalizePhone('098-588-0986')).toBe('+84985880986');
    expect(normalizePhone('(098) 588-0986')).toBe('+84985880986');
  });

  it('keeps already-normalized +84 numbers unchanged', () => {
    expect(normalizePhone('+84985880986')).toBe('+84985880986');
  });

  it('converts 84xxxxxxxxx (no plus) to +84xxxxxxxxx', () => {
    expect(normalizePhone('84985880986')).toBe('+84985880986');
  });

  it('accepts and keeps +84 prefix when user types both formats', () => {
    expect(normalizePhone('84 985 880 986')).toBe('+84985880986');
  });

  it('throws on empty or too-short input', () => {
    expect(() => normalizePhone('')).toThrow('Phone required');
    expect(() => normalizePhone('0985')).toThrow('Phone too short');
  });

  it('throws on non-numeric input', () => {
    expect(() => normalizePhone('hello')).toThrow();
  });

  it('throws if number has more than 12 digits after normalization', () => {
    expect(() => normalizePhone('098588098612345')).toThrow('Phone too long');
  });

  it('handles leading +84 with mixed separators', () => {
    expect(normalizePhone('+84 (985) 880-986')).toBe('+84985880986');
  });
});
```

- [ ] **Step 2: Run test — should fail with "Cannot find module"**

Run: `pnpm --filter @crm/shared test`

Expected: FAIL, `Cannot find module './phone.js'` or similar.

### Task 1.4: Implement phone normalization

**Files:**
- Create: `packages/shared/src/utils/phone.ts`

- [ ] **Step 1: Implement**

```ts
/**
 * Normalize Vietnamese phone numbers to +84XXXXXXXXX format.
 * Accepts: 0xxxxxxxxx, 84xxxxxxxxx, +84xxxxxxxxx (with optional spaces, dashes, parens).
 * Throws on empty, too-short, too-long, or non-numeric input.
 */
export function normalizePhone(input: string): string {
  if (!input || input.trim() === '') {
    throw new Error('Phone required');
  }

  // Strip all separators: spaces, dashes, parentheses, dots
  const cleaned = input.replace(/[\s\-().]/g, '');

  // Validate: must be all digits, optionally with leading +
  if (!/^\+?\d+$/.test(cleaned)) {
    throw new Error('Phone contains invalid characters');
  }

  let digits = cleaned.startsWith('+') ? cleaned.slice(1) : cleaned;

  // Handle leading 0 → replace with 84
  if (digits.startsWith('0')) {
    digits = '84' + digits.slice(1);
  }

  // Now digits should start with 84
  if (!digits.startsWith('84')) {
    throw new Error('Phone must be a Vietnamese number (leading 0, 84, or +84)');
  }

  if (digits.length < 11) {
    throw new Error('Phone too short');
  }
  if (digits.length > 12) {
    throw new Error('Phone too long');
  }

  return '+' + digits;
}
```

- [ ] **Step 2: Run test — should pass**

Run: `pnpm --filter @crm/shared test`

Expected: `Test Files 1 passed`, all 9 test cases pass.

- [ ] **Step 3: Commit**

```bash
git add packages/shared/
git commit -m "feat(shared): phone normalization with full test coverage"
```

### Task 1.5: ULID wrapper

**Files:**
- Create: `packages/shared/src/utils/ulid.ts`

- [ ] **Step 1:**

```ts
import { ulid } from 'ulid';

/** Generate a new time-ordered ULID. Lowercased for consistent URLs. */
export function newId(): string {
  return ulid().toLowerCase();
}
```

- [ ] **Step 2: Verify**

Run: `pnpm --filter @crm/shared typecheck`

Expected: pass.

### Task 1.6: Common Zod schemas

**Files:**
- Create: `packages/shared/src/schemas/common.ts`

- [ ] **Step 1:**

```ts
import { z } from 'zod';
import { normalizePhone } from '../utils/phone.js';

export const idSchema = z.string().min(1).max(32);

/** Accepts any VN phone format and transforms to +84 canonical. */
export const phoneSchema = z.string().transform((val, ctx) => {
  try {
    return normalizePhone(val);
  } catch (e) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: e instanceof Error ? e.message : 'Invalid phone',
    });
    return z.NEVER;
  }
});

export const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});
export type Pagination = z.infer<typeof paginationSchema>;

export const timestampSchema = z.number().int().nonnegative();
```

### Task 1.7: Auth schemas

**Files:**
- Create: `packages/shared/src/schemas/auth.ts`

- [ ] **Step 1:**

```ts
import { z } from 'zod';

export const usernameSchema = z
  .string()
  .min(3)
  .max(32)
  .regex(/^[a-z0-9._]+$/, 'Username must be lowercase a-z, 0-9, dot, underscore');

export const passwordSchema = z.string().min(6).max(128);

export const loginInputSchema = z.object({
  username: usernameSchema,
  password: z.string().min(1), // no complexity check on login, only on change
});
export type LoginInput = z.infer<typeof loginInputSchema>;

export const changePasswordInputSchema = z.object({
  oldPassword: z.string().min(1),
  newPassword: passwordSchema,
});
export type ChangePasswordInput = z.infer<typeof changePasswordInputSchema>;
```

### Task 1.8: User + Branch schemas

**Files:**
- Create: `packages/shared/src/schemas/branch.ts`
- Create: `packages/shared/src/schemas/user.ts`

- [ ] **Step 1: branch.ts**

```ts
import { z } from 'zod';
import { idSchema } from './common.js';

export const branchSchema = z.object({
  id: idSchema,
  code: z.string().min(2).max(10),
  name: z.string().min(1).max(100),
  address: z.string().max(200).nullable(),
  telegramGroupId: z.string().nullable(),
  active: z.boolean(),
  createdAt: z.number(),
  updatedAt: z.number(),
});
export type Branch = z.infer<typeof branchSchema>;

export const createBranchInputSchema = branchSchema.omit({
  id: true,
  createdAt: true,
  updatedAt: true,
  active: true,
}).extend({ active: z.boolean().default(true) });
```

- [ ] **Step 2: user.ts**

```ts
import { z } from 'zod';
import { idSchema } from './common.js';
import { usernameSchema, passwordSchema } from './auth.js';
import { ROLES } from '../enums.js';

export const roleSchema = z.enum(ROLES);

export const userPublicSchema = z.object({
  id: idSchema,
  username: usernameSchema,
  fullName: z.string().min(1).max(100),
  displayName: z.string().min(1).max(100),
  role: roleSchema,
  branchId: idSchema.nullable(),
  telegramChatId: z.string().nullable(),
  telegramUsername: z.string().nullable(),
  phone: z.string().nullable(),
  active: z.boolean(),
  mustChangePassword: z.boolean(),
  createdAt: z.number(),
  updatedAt: z.number(),
});
export type UserPublic = z.infer<typeof userPublicSchema>;

export const createUserInputSchema = z
  .object({
    username: usernameSchema,
    password: passwordSchema,
    fullName: z.string().min(1).max(100),
    displayName: z.string().min(1).max(100),
    role: roleSchema,
    branchId: idSchema.nullable(),
    phone: z.string().nullable().optional(),
  })
  .refine(
    (v) => (v.role === 'super_admin' || v.role === 'marketing' ? v.branchId === null : v.branchId !== null),
    { message: 'super_admin and marketing must have null branchId; admin and sale must have a branchId' },
  );
export type CreateUserInput = z.infer<typeof createUserInputSchema>;

export const updateUserInputSchema = z.object({
  fullName: z.string().min(1).max(100).optional(),
  displayName: z.string().min(1).max(100).optional(),
  phone: z.string().nullable().optional(),
  branchId: idSchema.nullable().optional(),
  active: z.boolean().optional(),
});

export const resetPasswordInputSchema = z.object({
  newPassword: passwordSchema,
});

export const saleWithLoadSchema = z.object({
  id: idSchema,
  displayName: z.string(),
  branchId: idSchema.nullable(),
  activeLeadCount: z.number().int().nonnegative(),
});
```

### Task 1.9: Customer + Lead + Purchase schemas

**Files:**
- Create: `packages/shared/src/schemas/customer.ts`
- Create: `packages/shared/src/schemas/lead.ts`
- Create: `packages/shared/src/schemas/purchase.ts`

- [ ] **Step 1: customer.ts**

```ts
import { z } from 'zod';
import { idSchema, phoneSchema } from './common.js';

export const customerSchema = z.object({
  id: idSchema,
  phone: z.string(), // already normalized in DB
  fullName: z.string().nullable(),
  area: z.string().nullable(),
  notes: z.string().nullable(),
  firstSeenAt: z.number(),
  lastSeenAt: z.number(),
  totalLeads: z.number().int().nonnegative(),
  hasPurchased: z.boolean(),
});
export type Customer = z.infer<typeof customerSchema>;

export const lookupByPhoneInputSchema = z.object({
  phone: phoneSchema,
});
```

- [ ] **Step 2: lead.ts**

```ts
import { z } from 'zod';
import { idSchema, phoneSchema, paginationSchema } from './common.js';
import { LEAD_STATUSES, PRIORITIES } from '../enums.js';

export const leadStatusSchema = z.enum(LEAD_STATUSES);
export const prioritySchema = z.enum(PRIORITIES);

export const leadSchema = z.object({
  id: idSchema,
  customerId: idSchema,
  branchId: idSchema.nullable(),
  assignedSaleId: idSchema.nullable(),
  sourceId: idSchema.nullable(),
  status: leadStatusSchema,
  priority: prioritySchema,
  receivedAt: z.number(),
  assignedAt: z.number().nullable(),
  acceptedAt: z.number().nullable(),
  lastStatusAt: z.number(),
  saleNote: z.string().nullable(),
  adminNote: z.string().nullable(),
  closedAt: z.number().nullable(),
  createdBy: idSchema,
  createdAt: z.number(),
  updatedAt: z.number(),
});
export type Lead = z.infer<typeof leadSchema>;

export const createLeadInputSchema = z.object({
  phone: phoneSchema,
  fullName: z.string().min(1).max(100),
  area: z.string().max(100).nullable().optional(),
  sourceId: idSchema,
  vehicleModelIds: z.array(idSchema).default([]),
  priority: prioritySchema.default('warm'),
  adminNote: z.string().max(2000).nullable().optional(),
  assignToSaleId: idSchema.nullable().optional(),
  branchId: idSchema.nullable().optional(), // derived from assignee if not provided
  /** When client has seen a duplicate warning, they pass the existing customerId here to merge history */
  mergeIntoCustomerId: idSchema.nullable().optional(),
});
export type CreateLeadInput = z.infer<typeof createLeadInputSchema>;

export const updateLeadInfoInputSchema = z.object({
  fullName: z.string().min(1).max(100).optional(),
  area: z.string().max(100).nullable().optional(),
  sourceId: idSchema.optional(),
  vehicleModelIds: z.array(idSchema).optional(),
  priority: prioritySchema.optional(),
  adminNote: z.string().max(2000).nullable().optional(),
});

export const assignLeadInputSchema = z.object({ saleId: idSchema });

export const changeStatusInputSchema = z.object({
  status: leadStatusSchema,
  note: z.string().max(2000).nullable().optional(),
});

export const changePriorityInputSchema = z.object({ priority: prioritySchema });

export const addNoteInputSchema = z.object({
  content: z.string().min(1).max(2000),
  type: z.enum(['sale', 'admin']),
});

export const listLeadsQuerySchema = paginationSchema.extend({
  status: leadStatusSchema.optional(),
  priority: prioritySchema.optional(),
  branchId: idSchema.optional(),
  saleId: idSchema.optional(),
  sourceId: idSchema.optional(),
  q: z.string().max(100).optional(),
  dateFrom: z.coerce.number().optional(),
  dateTo: z.coerce.number().optional(),
  sort: z.enum(['newest', 'oldest', 'stale']).default('newest'),
});
export type ListLeadsQuery = z.infer<typeof listLeadsQuerySchema>;

export const mergeLeadsInputSchema = z.object({
  primaryLeadId: idSchema,
  mergeLeadIds: z.array(idSchema).min(1).max(10),
});
```

- [ ] **Step 3: purchase.ts**

```ts
import { z } from 'zod';
import { idSchema } from './common.js';
import { PAYMENT_METHODS } from '../enums.js';

export const closePurchaseInputSchema = z.object({
  vehicleModelId: idSchema,
  color: z.string().min(1).max(50),
  salePrice: z.number().int().positive(),
  paymentMethod: z.enum(PAYMENT_METHODS),
  invoiceNumber: z.string().max(50).nullable().optional(),
  purchasedAt: z.number().int().positive().optional(), // defaults to now on server
});
export type ClosePurchaseInput = z.infer<typeof closePurchaseInputSchema>;
```

### Task 1.10: Schemas index barrel

**Files:**
- Create: `packages/shared/src/schemas/index.ts`

- [ ] **Step 1:**

```ts
export * from './common.js';
export * from './auth.js';
export * from './branch.js';
export * from './user.js';
export * from './customer.js';
export * from './lead.js';
export * from './purchase.js';
```

### Task 1.11: Verify shared package typechecks and tests green

- [ ] **Step 1:**

Run: `pnpm --filter @crm/shared typecheck`

Expected: no errors.

- [ ] **Step 2:**

Run: `pnpm --filter @crm/shared test`

Expected: phone.test.ts all pass.

### Task 1.12: Commit shared package complete

- [ ] **Step 1:**

```bash
git add packages/shared/
git commit -m "feat(shared): enums and Zod schemas for all domains"
```

---

## Phase 2 — DB Package (Drizzle schema + migrations + seeds) (tasks 2.1–2.14)

Goal: `packages/db` owns the Drizzle schema for all 11 tables (including `notification_log` and `system_settings`, which are used only from sub-plan 2 onward but live in this schema now to avoid a second migration later). Migrations are generated from the schema via `drizzle-kit`. Two seed files: `minimal` for local dev first-run, `test` for integration tests.

### Task 2.1: Create db package skeleton

**Files:**
- Create: `packages/db/package.json`
- Create: `packages/db/tsconfig.json`

- [ ] **Step 1: package.json**

```json
{
  "name": "@crm/db",
  "version": "0.1.0",
  "private": true,
  "type": "module",
  "main": "./src/index.ts",
  "exports": {
    ".": "./src/index.ts",
    "./schema": "./src/schema.ts",
    "./seeds/minimal": "./src/seeds/minimal.ts",
    "./seeds/test": "./src/seeds/test.ts"
  },
  "scripts": {
    "typecheck": "tsc --noEmit",
    "generate": "drizzle-kit generate",
    "lint": "eslint src --ext .ts",
    "test": "echo 'no tests in db package'"
  },
  "dependencies": {
    "drizzle-orm": "0.35.0",
    "@crm/shared": "workspace:*"
  },
  "devDependencies": {
    "drizzle-kit": "0.26.0",
    "@cloudflare/workers-types": "4.20241004.0",
    "better-sqlite3": "11.3.0",
    "@types/better-sqlite3": "7.6.11"
  }
}
```

- [ ] **Step 2: tsconfig.json**

```json
{
  "extends": "../../tsconfig.base.json",
  "compilerOptions": {
    "rootDir": "./src",
    "types": ["@cloudflare/workers-types"],
    "noEmit": true
  },
  "include": ["src/**/*", "drizzle.config.ts"],
  "exclude": ["node_modules"]
}
```

- [ ] **Step 3: Install**

Run: `pnpm install`

### Task 2.2: Create drizzle.config.ts

**Files:**
- Create: `packages/db/drizzle.config.ts`

- [ ] **Step 1:**

```ts
import { defineConfig } from 'drizzle-kit';

export default defineConfig({
  dialect: 'sqlite',
  schema: './src/schema.ts',
  out: './src/migrations',
  verbose: true,
  strict: true,
});
```

### Task 2.3: Drizzle schema — branches, users, sessions are dropped per spec

**Files:**
- Create: `packages/db/src/schema.ts`

- [ ] **Step 1: First chunk — branches, users, lead_sources, vehicle_models**

```ts
import { sqliteTable, text, integer, primaryKey, index } from 'drizzle-orm/sqlite-core';

/* -------------------------------------------------------------------------
 * branches
 * ------------------------------------------------------------------------- */
export const branches = sqliteTable('branches', {
  id: text('id').primaryKey(),
  code: text('code').notNull().unique(),
  name: text('name').notNull(),
  address: text('address'),
  telegramGroupId: text('telegram_group_id'),
  active: integer('active', { mode: 'boolean' }).notNull().default(true),
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull(),
});

/* -------------------------------------------------------------------------
 * users
 * ------------------------------------------------------------------------- */
export const users = sqliteTable(
  'users',
  {
    id: text('id').primaryKey(),
    username: text('username').notNull().unique(),
    passwordHash: text('password_hash').notNull(),
    mustChangePassword: integer('must_change_password', { mode: 'boolean' }).notNull().default(true),
    fullName: text('full_name').notNull(),
    displayName: text('display_name').notNull(),
    role: text('role').notNull(), // 'super_admin' | 'admin' | 'marketing' | 'sale'
    branchId: text('branch_id').references(() => branches.id),
    telegramChatId: text('telegram_chat_id'),
    telegramUsername: text('telegram_username'),
    phone: text('phone'),
    active: integer('active', { mode: 'boolean' }).notNull().default(true),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
  },
  (t) => ({
    idxRole: index('idx_users_role').on(t.role),
    idxBranch: index('idx_users_branch').on(t.branchId),
  }),
);

/* -------------------------------------------------------------------------
 * lead_sources
 * ------------------------------------------------------------------------- */
export const leadSources = sqliteTable('lead_sources', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  icon: text('icon'),
  sortOrder: integer('sort_order').notNull().default(0),
  active: integer('active', { mode: 'boolean' }).notNull().default(true),
});

/* -------------------------------------------------------------------------
 * vehicle_models
 * ------------------------------------------------------------------------- */
export const vehicleModels = sqliteTable('vehicle_models', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  category: text('category'),
  basePrice: integer('base_price'),
  active: integer('active', { mode: 'boolean' }).notNull().default(true),
  sortOrder: integer('sort_order').notNull().default(0),
});
```

### Task 2.4: Drizzle schema — customers and leads

**Files:**
- Modify: `packages/db/src/schema.ts` (append)

- [ ] **Step 1: Append**

```ts
/* -------------------------------------------------------------------------
 * customers
 * ------------------------------------------------------------------------- */
export const customers = sqliteTable(
  'customers',
  {
    id: text('id').primaryKey(),
    phone: text('phone').notNull().unique(),
    fullName: text('full_name'),
    area: text('area'),
    notes: text('notes'),
    firstSeenAt: integer('first_seen_at').notNull(),
    lastSeenAt: integer('last_seen_at').notNull(),
    totalLeads: integer('total_leads').notNull().default(0),
    hasPurchased: integer('has_purchased', { mode: 'boolean' }).notNull().default(false),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
  },
  (t) => ({
    idxPhone: index('idx_customers_phone').on(t.phone),
  }),
);

/* -------------------------------------------------------------------------
 * leads
 * ------------------------------------------------------------------------- */
export const leads = sqliteTable(
  'leads',
  {
    id: text('id').primaryKey(),
    customerId: text('customer_id')
      .notNull()
      .references(() => customers.id),
    branchId: text('branch_id').references(() => branches.id),
    assignedSaleId: text('assigned_sale_id').references(() => users.id),
    sourceId: text('source_id').references(() => leadSources.id),
    status: text('status').notNull(),
    priority: text('priority').notNull().default('warm'),
    receivedAt: integer('received_at').notNull(),
    assignedAt: integer('assigned_at'),
    acceptedAt: integer('accepted_at'),
    lastStatusAt: integer('last_status_at').notNull(),
    saleNote: text('sale_note'),
    adminNote: text('admin_note'),
    closedAt: integer('closed_at'),
    createdBy: text('created_by')
      .notNull()
      .references(() => users.id),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
  },
  (t) => ({
    idxSaleStatus: index('idx_leads_sale_status').on(t.assignedSaleId, t.status),
    idxBranchStatus: index('idx_leads_branch_status').on(t.branchId, t.status),
    idxLastStatus: index('idx_leads_last_status').on(t.lastStatusAt),
    idxPriorityStatus: index('idx_leads_priority_status').on(t.priority, t.status),
    idxCustomer: index('idx_leads_customer').on(t.customerId),
  }),
);
```

### Task 2.5: Drizzle schema — activities, vehicle interests, purchases, notifications, settings

**Files:**
- Modify: `packages/db/src/schema.ts` (append)

- [ ] **Step 1: Append**

```ts
/* -------------------------------------------------------------------------
 * lead_vehicle_interests (N-N)
 * ------------------------------------------------------------------------- */
export const leadVehicleInterests = sqliteTable(
  'lead_vehicle_interests',
  {
    leadId: text('lead_id')
      .notNull()
      .references(() => leads.id, { onDelete: 'cascade' }),
    vehicleModelId: text('vehicle_model_id')
      .notNull()
      .references(() => vehicleModels.id),
  },
  (t) => ({
    pk: primaryKey({ columns: [t.leadId, t.vehicleModelId] }),
  }),
);

/* -------------------------------------------------------------------------
 * lead_activities
 * ------------------------------------------------------------------------- */
export const leadActivities = sqliteTable(
  'lead_activities',
  {
    id: text('id').primaryKey(),
    leadId: text('lead_id')
      .notNull()
      .references(() => leads.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => users.id),
    type: text('type').notNull(),
    fromValue: text('from_value'), // JSON
    toValue: text('to_value'), // JSON
    content: text('content'),
    createdAt: integer('created_at').notNull(),
  },
  (t) => ({
    idxLeadCreated: index('idx_activities_lead_created').on(t.leadId, t.createdAt),
  }),
);

/* -------------------------------------------------------------------------
 * lead_purchases
 * ------------------------------------------------------------------------- */
export const leadPurchases = sqliteTable('lead_purchases', {
  leadId: text('lead_id')
    .primaryKey()
    .references(() => leads.id, { onDelete: 'cascade' }),
  vehicleModelId: text('vehicle_model_id')
    .notNull()
    .references(() => vehicleModels.id),
  color: text('color'),
  salePrice: integer('sale_price').notNull(),
  paymentMethod: text('payment_method').notNull(),
  invoiceNumber: text('invoice_number'),
  purchasedAt: integer('purchased_at').notNull(),
  createdBy: text('created_by')
    .notNull()
    .references(() => users.id),
  createdAt: integer('created_at').notNull(),
});

/* -------------------------------------------------------------------------
 * notification_log (populated from sub-plan 2, schema ready now)
 * ------------------------------------------------------------------------- */
export const notificationLog = sqliteTable(
  'notification_log',
  {
    id: text('id').primaryKey(),
    type: text('type').notNull(),
    targetChatId: text('target_chat_id').notNull(),
    targetUserId: text('target_user_id').references(() => users.id),
    relatedLeadId: text('related_lead_id').references(() => leads.id),
    payload: text('payload').notNull(),
    status: text('status').notNull().default('pending'),
    attempts: integer('attempts').notNull().default(0),
    lastError: text('last_error'),
    scheduledAt: integer('scheduled_at').notNull(),
    sentAt: integer('sent_at'),
    createdAt: integer('created_at').notNull(),
  },
  (t) => ({
    idxDispatch: index('idx_notif_dispatch').on(t.status, t.scheduledAt),
    idxLeadType: index('idx_notif_lead_type').on(t.relatedLeadId, t.type, t.createdAt),
  }),
);

/* -------------------------------------------------------------------------
 * system_settings
 * ------------------------------------------------------------------------- */
export const systemSettings = sqliteTable('system_settings', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
  updatedAt: integer('updated_at').notNull(),
});
```

### Task 2.6: Db package index + type exports

**Files:**
- Create: `packages/db/src/index.ts`

- [ ] **Step 1:**

```ts
export * as schema from './schema.js';
export { schema as tables } from './schema.js';

// Re-export specific tables for convenience
export {
  branches,
  users,
  leadSources,
  vehicleModels,
  customers,
  leads,
  leadVehicleInterests,
  leadActivities,
  leadPurchases,
  notificationLog,
  systemSettings,
} from './schema.js';

import type {
  branches as BranchesTable,
  users as UsersTable,
  leads as LeadsTable,
  customers as CustomersTable,
} from './schema.js';

export type BranchRow = typeof BranchesTable.$inferSelect;
export type BranchInsert = typeof BranchesTable.$inferInsert;
export type UserRow = typeof UsersTable.$inferSelect;
export type UserInsert = typeof UsersTable.$inferInsert;
export type LeadRow = typeof LeadsTable.$inferSelect;
export type LeadInsert = typeof LeadsTable.$inferInsert;
export type CustomerRow = typeof CustomersTable.$inferSelect;
export type CustomerInsert = typeof CustomersTable.$inferInsert;
```

### Task 2.7: Typecheck + generate initial migration

- [ ] **Step 1: Typecheck**

Run: `pnpm --filter @crm/db typecheck`

Expected: no errors.

- [ ] **Step 2: Generate migration**

Run: `pnpm --filter @crm/db generate`

Expected: creates `packages/db/src/migrations/0000_<name>.sql` with all CREATE TABLE statements and indexes.

- [ ] **Step 3: Inspect the generated migration** by reading the file, confirm all 11 tables are present.

### Task 2.8: Minimal seed module

**Files:**
- Create: `packages/db/src/seeds/minimal.ts`

- [ ] **Step 1:**

```ts
import type { DrizzleD1Database } from 'drizzle-orm/d1';
import { newId } from '@crm/shared/utils/ulid';
import { branches, users, leadSources, vehicleModels } from '../schema.js';

export interface SeedOptions {
  superAdminPasswordHash: string; // caller hashes since we don't want crypto deps here
}

/**
 * Minimal seed for local dev first-run and for tests.
 * Creates: 6 branches, 9 lead sources + 2 meta sources, 10 vehicle models, 1 super_admin user.
 * Idempotent: skips rows that already exist (checked by primary key).
 */
export async function seedMinimal(db: DrizzleD1Database<any>, opts: SeedOptions): Promise<void> {
  const now = Date.now();

  const branchRows = [
    { id: 'cs1', code: 'CS1', name: 'Việt Hùng - CS1' },
    { id: 'cs2', code: 'CS2', name: 'Việt Hùng - CS2' },
    { id: 'cs3', code: 'CS3', name: 'Việt Hùng - CS3' },
    { id: 'cs4', code: 'CS4', name: 'Việt Hùng - CS4' },
    { id: 'cs5', code: 'CS5', name: 'Việt Hùng - CS5' },
    { id: 'cs6', code: 'CS6', name: 'Việt Hùng - CS6' },
  ].map((b) => ({
    ...b,
    address: null,
    telegramGroupId: null,
    active: true,
    createdAt: now,
    updatedAt: now,
  }));

  await db.insert(branches).values(branchRows).onConflictDoNothing();

  const sourceRows = [
    { id: 'fb_ads', name: 'FB Ads', icon: '📘', sortOrder: 1 },
    { id: 'comment_fb', name: 'Comment FB', icon: '💬', sortOrder: 2 },
    { id: 'inbox_fb', name: 'Inbox FB', icon: '📨', sortOrder: 3 },
    { id: 'zalo', name: 'Zalo OA', icon: '🟦', sortOrder: 4 },
    { id: 'call_in', name: 'Gọi đến', icon: '📞', sortOrder: 5 },
    { id: 'website', name: 'Website', icon: '🌐', sortOrder: 6 },
    { id: 'referral', name: 'Giới thiệu', icon: '🤝', sortOrder: 7 },
    { id: 'tiktok', name: 'TikTok', icon: '🎵', sortOrder: 8 },
    { id: 'event', name: 'Sự kiện', icon: '🎪', sortOrder: 9 },
    { id: 'old_customer', name: 'Khách cũ sửa chữa', icon: '🔧', sortOrder: 10 },
    { id: 'carry_over', name: 'Chuyển tháng trước', icon: '📅', sortOrder: 11 },
  ].map((s) => ({ ...s, active: true }));

  await db.insert(leadSources).values(sourceRows).onConflictDoNothing();

  const vehicleRows = [
    { id: 'feliz-s', name: 'Feliz S', category: 'scooter', basePrice: 29900000 },
    { id: 'feliz-2025', name: 'Feliz 2025', category: 'scooter', basePrice: 32500000 },
    { id: 'evo-lite', name: 'Evo Lite', category: 'scooter', basePrice: 22000000 },
    { id: 'evo-grand', name: 'Evo Grand', category: 'scooter', basePrice: 25000000 },
    { id: 'evo-max', name: 'Evo Max', category: 'scooter', basePrice: 27500000 },
    { id: 'klara-s', name: 'Klara S', category: 'scooter', basePrice: 37000000 },
    { id: 'klara-a2', name: 'Klara A2', category: 'scooter', basePrice: 34000000 },
    { id: 'vento-neo', name: 'Vento Neo', category: 'scooter', basePrice: 56000000 },
    { id: 'theon-s', name: 'Theon S', category: 'motorbike', basePrice: 72000000 },
    { id: 'tempest', name: 'Tempest', category: 'motorbike', basePrice: 79000000 },
  ].map((v, i) => ({ ...v, active: true, sortOrder: i + 1 }));

  await db.insert(vehicleModels).values(vehicleRows).onConflictDoNothing();

  await db
    .insert(users)
    .values({
      id: newId(),
      username: 'ceo',
      passwordHash: opts.superAdminPasswordHash,
      mustChangePassword: true,
      fullName: 'CEO Việt Hùng',
      displayName: 'CEO Việt Hùng',
      role: 'super_admin',
      branchId: null,
      telegramChatId: null,
      telegramUsername: null,
      phone: null,
      active: true,
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoNothing();
}
```

### Task 2.9: Test-fixture seed module

**Files:**
- Create: `packages/db/src/seeds/test.ts`

- [ ] **Step 1:**

```ts
import type { DrizzleD1Database } from 'drizzle-orm/d1';
import { newId } from '@crm/shared/utils/ulid';
import {
  branches,
  users,
  leadSources,
  vehicleModels,
  customers,
  leads,
  leadActivities,
} from '../schema.js';
import { seedMinimal } from './minimal.js';

export interface TestSeedResult {
  superAdmin: { id: string; username: string };
  marketing: { id: string; username: string };
  adminCs1: { id: string; username: string };
  adminCs2: { id: string; username: string };
  saleCs1A: { id: string; username: string };
  saleCs1B: { id: string; username: string };
  saleCs2A: { id: string; username: string };
  customerIds: string[];
  leadIds: string[];
}

/**
 * Fuller seed for integration tests and e2e: 6 branches, 10 sources, 10 vehicles,
 * 1 super_admin + 1 marketing + 2 admins + 3 sales, 1 existing customer (for dup testing),
 * 2 existing leads in different statuses.
 *
 * All test users share the same passwordHash (caller supplies).
 */
export async function seedTest(
  db: DrizzleD1Database<any>,
  opts: { testPasswordHash: string },
): Promise<TestSeedResult> {
  await seedMinimal(db, { superAdminPasswordHash: opts.testPasswordHash });

  const now = Date.now();

  const result = {
    superAdmin: { id: '', username: 'ceo' },
    marketing: { id: newId(), username: 'mkt.trang' },
    adminCs1: { id: newId(), username: 'admin.cs1' },
    adminCs2: { id: newId(), username: 'admin.cs2' },
    saleCs1A: { id: newId(), username: 'linh.cs1' },
    saleCs1B: { id: newId(), username: 'phuong.cs1' },
    saleCs2A: { id: newId(), username: 'thanh.cs2' },
    customerIds: [] as string[],
    leadIds: [] as string[],
  } satisfies TestSeedResult;

  // Look up super admin id (seeded by minimal)
  // NOTE: minimal seed uses a fresh ULID, so we select the row by username.
  const rows = await db.select().from(users);
  const superRow = rows.find((r) => r.username === 'ceo');
  if (!superRow) throw new Error('Seed error: ceo user missing after minimal seed');
  result.superAdmin.id = superRow.id;

  const baseUser = {
    passwordHash: opts.testPasswordHash,
    mustChangePassword: false, // tests skip the forced flow
    telegramChatId: null,
    telegramUsername: null,
    phone: null,
    active: true,
    createdAt: now,
    updatedAt: now,
  };

  await db.insert(users).values([
    {
      ...baseUser,
      id: result.marketing.id,
      username: result.marketing.username,
      fullName: 'Chị Trang',
      displayName: 'Chị Trang - MKT',
      role: 'marketing',
      branchId: null,
    },
    {
      ...baseUser,
      id: result.adminCs1.id,
      username: result.adminCs1.username,
      fullName: 'Admin CS1',
      displayName: 'Admin CS1',
      role: 'admin',
      branchId: 'cs1',
    },
    {
      ...baseUser,
      id: result.adminCs2.id,
      username: result.adminCs2.username,
      fullName: 'Admin CS2',
      displayName: 'Admin CS2',
      role: 'admin',
      branchId: 'cs2',
    },
    {
      ...baseUser,
      id: result.saleCs1A.id,
      username: result.saleCs1A.username,
      fullName: 'Chị Linh',
      displayName: 'Chị Linh - CS1',
      role: 'sale',
      branchId: 'cs1',
    },
    {
      ...baseUser,
      id: result.saleCs1B.id,
      username: result.saleCs1B.username,
      fullName: 'Chị Phương',
      displayName: 'Chị Phương - CS1',
      role: 'sale',
      branchId: 'cs1',
    },
    {
      ...baseUser,
      id: result.saleCs2A.id,
      username: result.saleCs2A.username,
      fullName: 'Chị Thanh',
      displayName: 'Chị Thanh - CS2',
      role: 'sale',
      branchId: 'cs2',
    },
  ]);

  // Existing customer for duplicate testing
  const cust1Id = newId();
  result.customerIds.push(cust1Id);
  await db.insert(customers).values({
    id: cust1Id,
    phone: '+84985880986',
    fullName: 'Nguyễn Huy Cường',
    area: 'Phúc Yên',
    notes: null,
    firstSeenAt: now - 86400000 * 30,
    lastSeenAt: now - 86400000 * 5,
    totalLeads: 1,
    hasPurchased: false,
    createdAt: now - 86400000 * 30,
    updatedAt: now - 86400000 * 5,
  });

  // One existing lead for the above customer — status considering, assigned to linh.cs1
  const lead1Id = newId();
  result.leadIds.push(lead1Id);
  await db.insert(leads).values({
    id: lead1Id,
    customerId: cust1Id,
    branchId: 'cs1',
    assignedSaleId: result.saleCs1A.id,
    sourceId: 'carry_over',
    status: 'considering',
    priority: 'hot',
    receivedAt: now - 86400000 * 5,
    assignedAt: now - 86400000 * 5,
    acceptedAt: now - 86400000 * 5 + 1000,
    lastStatusAt: now - 86400000 * 2,
    saleNote: 'Khách đang cân nhắc Feliz 2025',
    adminNote: 'KH từ T3 chuyển',
    closedAt: null,
    createdBy: result.marketing.id,
    createdAt: now - 86400000 * 5,
    updatedAt: now - 86400000 * 2,
  });

  await db.insert(leadActivities).values({
    id: newId(),
    leadId: lead1Id,
    userId: result.marketing.id,
    type: 'created',
    fromValue: null,
    toValue: null,
    content: null,
    createdAt: now - 86400000 * 5,
  });

  return result;
}
```

### Task 2.10: Typecheck db package

- [ ] **Step 1:**

Run: `pnpm --filter @crm/db typecheck`

Expected: no errors.

### Task 2.11: Commit db package

- [ ] **Step 1:**

```bash
git add packages/db/
git commit -m "feat(db): Drizzle schema for all 11 tables, seeds for dev and tests"
```

---

## Phase 3 — API Scaffold (tasks 3.1–3.18)

Goal: a Hono Worker with D1 binding, Miniflare dev + test harness, JWT + PBKDF2 utilities, error handling, and auth/rbac middleware — but no business modules yet. Ends with a working `GET /api/v1/health` route that a Vitest integration test hits.

### Task 3.1: Create api package skeleton

**Files:**
- Create: `apps/api/package.json`
- Create: `apps/api/tsconfig.json`
- Create: `apps/api/wrangler.toml`

- [ ] **Step 1: package.json**

```json
{
  "name": "@crm/api",
  "version": "0.1.0",
  "private": true,
  "type": "module",
  "scripts": {
    "dev": "wrangler dev --port 8787 --local --persist-to .wrangler/state",
    "build": "wrangler deploy --dry-run --outdir dist",
    "typecheck": "tsc --noEmit",
    "test": "vitest run",
    "test:watch": "vitest",
    "lint": "eslint src --ext .ts",
    "db:migrate:local": "wrangler d1 migrations apply crm_vfvh --local --persist-to .wrangler/state",
    "db:seed:local": "tsx scripts/seed-local.ts"
  },
  "dependencies": {
    "hono": "4.6.3",
    "drizzle-orm": "0.35.0",
    "zod": "3.23.8",
    "@crm/shared": "workspace:*",
    "@crm/db": "workspace:*"
  },
  "devDependencies": {
    "@cloudflare/workers-types": "4.20241004.0",
    "wrangler": "3.80.0",
    "vitest": "2.1.2",
    "@cloudflare/vitest-pool-workers": "0.5.15",
    "miniflare": "3.20241004.0",
    "typescript": "5.6.2",
    "tsx": "4.19.1",
    "better-sqlite3": "11.3.0"
  }
}
```

- [ ] **Step 2: tsconfig.json**

```json
{
  "extends": "../../tsconfig.base.json",
  "compilerOptions": {
    "rootDir": "./src",
    "types": ["@cloudflare/workers-types", "vitest/globals"],
    "noEmit": true,
    "jsx": "react-jsx"
  },
  "include": ["src/**/*", "scripts/**/*"],
  "exclude": ["node_modules", "dist", ".wrangler"]
}
```

- [ ] **Step 3: wrangler.toml**

```toml
name = "crm-vfvh-api"
main = "src/index.ts"
compatibility_date = "2024-10-04"
compatibility_flags = ["nodejs_compat"]

workers_dev = true

[[d1_databases]]
binding = "DB"
database_name = "crm_vfvh"
database_id = "local-placeholder-replaced-in-subplan-4"
migrations_dir = "../../packages/db/src/migrations"

[vars]
ENVIRONMENT = "development"

# Secrets (set via `wrangler secret put` in sub-plan 4):
#   JWT_SECRET
#   TELEGRAM_BOT_TOKEN (sub-plan 2)
#   TELEGRAM_BOT_USERNAME (sub-plan 2)
```

- [ ] **Step 4: Install**

Run: `pnpm install`

### Task 3.2: Env bindings type

**Files:**
- Create: `apps/api/src/env.ts`

- [ ] **Step 1:**

```ts
import type { D1Database } from '@cloudflare/workers-types';

export interface CloudflareBindings {
  DB: D1Database;
  ENVIRONMENT: 'development' | 'staging' | 'production';
  JWT_SECRET: string;
}

export interface RequestContext {
  user?: {
    id: string;
    username: string;
    role: 'super_admin' | 'admin' | 'marketing' | 'sale';
    branchId: string | null;
    mustChangePassword: boolean;
  };
}
```

### Task 3.3: DB client factory

**Files:**
- Create: `apps/api/src/lib/db.ts`

- [ ] **Step 1:**

```ts
import { drizzle, type DrizzleD1Database } from 'drizzle-orm/d1';
import * as schema from '@crm/db/schema';
import type { D1Database } from '@cloudflare/workers-types';

export type AppDb = DrizzleD1Database<typeof schema>;

export function createDb(d1: D1Database): AppDb {
  return drizzle(d1, { schema });
}
```

### Task 3.4: Error classes + error handler middleware

**Files:**
- Create: `apps/api/src/lib/errors.ts`
- Create: `apps/api/src/middleware/errorHandler.ts`

- [ ] **Step 1: errors.ts**

```ts
export class AppError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = 'AppError';
  }
}

export class BadRequestError extends AppError {
  constructor(message: string, details?: unknown) {
    super(400, 'bad_request', message, details);
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = 'Unauthorized') {
    super(401, 'unauthorized', message);
  }
}

export class ForbiddenError extends AppError {
  constructor(message = 'Forbidden') {
    super(403, 'forbidden', message);
  }
}

export class NotFoundError extends AppError {
  constructor(message = 'Not found') {
    super(404, 'not_found', message);
  }
}

export class ConflictError extends AppError {
  constructor(message: string, details?: unknown) {
    super(409, 'conflict', message, details);
  }
}
```

- [ ] **Step 2: errorHandler.ts**

```ts
import type { MiddlewareHandler } from 'hono';
import { ZodError } from 'zod';
import { AppError } from '../lib/errors.js';

export const errorHandler: MiddlewareHandler = async (c, next) => {
  try {
    await next();
  } catch (err) {
    if (err instanceof AppError) {
      return c.json(
        { error: { code: err.code, message: err.message, details: err.details ?? null } },
        err.status as 400 | 401 | 403 | 404 | 409 | 500,
      );
    }
    if (err instanceof ZodError) {
      return c.json(
        {
          error: {
            code: 'validation_error',
            message: 'Invalid input',
            details: err.flatten(),
          },
        },
        400,
      );
    }
    console.error('[unhandled]', err);
    return c.json({ error: { code: 'internal_error', message: 'Internal server error' } }, 500);
  }
};
```

### Task 3.5: TDD — password hash (write failing tests)

**Files:**
- Create: `apps/api/src/__tests__/unit/password.test.ts`

- [ ] **Step 1: Failing tests**

```ts
import { describe, it, expect } from 'vitest';
import { hashPassword, verifyPassword } from '../../lib/password.js';

describe('password', () => {
  it('hashes and verifies a correct password', async () => {
    const hash = await hashPassword('hunter2');
    expect(hash).toMatch(/^pbkdf2\$/);
    expect(await verifyPassword('hunter2', hash)).toBe(true);
  });

  it('rejects an incorrect password', async () => {
    const hash = await hashPassword('hunter2');
    expect(await verifyPassword('wrong', hash)).toBe(false);
  });

  it('produces distinct hashes for the same password (salted)', async () => {
    const h1 = await hashPassword('same');
    const h2 = await hashPassword('same');
    expect(h1).not.toBe(h2);
    expect(await verifyPassword('same', h1)).toBe(true);
    expect(await verifyPassword('same', h2)).toBe(true);
  });

  it('rejects malformed hash strings', async () => {
    await expect(verifyPassword('x', 'not-a-hash')).resolves.toBe(false);
  });
});
```

- [ ] **Step 2: Run — should fail with missing module**

Run: `pnpm --filter @crm/api test -- password.test.ts`

Expected: FAIL `Cannot find module`.

### Task 3.6: Implement password.ts (Web Crypto PBKDF2)

**Files:**
- Create: `apps/api/src/lib/password.ts`

- [ ] **Step 1:**

```ts
/**
 * PBKDF2-SHA256 password hashing using native Web Crypto API.
 * Works in Cloudflare Workers without any extra dependencies.
 *
 * Hash format: `pbkdf2$<iterations>$<saltBase64>$<derivedKeyBase64>`
 */

const ITERATIONS = 100_000;
const KEY_LENGTH_BITS = 256;
const SALT_LENGTH_BYTES = 16;

function toBase64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]!);
  return btoa(s);
}

function fromBase64(s: string): Uint8Array {
  const bin = atob(s);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

async function derive(password: string, salt: Uint8Array, iterations: number): Promise<Uint8Array> {
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    { name: 'PBKDF2' },
    false,
    ['deriveBits'],
  );
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
    keyMaterial,
    KEY_LENGTH_BITS,
  );
  return new Uint8Array(bits);
}

export async function hashPassword(plain: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(SALT_LENGTH_BYTES));
  const derived = await derive(plain, salt, ITERATIONS);
  return `pbkdf2$${ITERATIONS}$${toBase64(salt)}$${toBase64(derived)}`;
}

export async function verifyPassword(plain: string, stored: string): Promise<boolean> {
  try {
    const parts = stored.split('$');
    if (parts.length !== 4 || parts[0] !== 'pbkdf2') return false;
    const iterations = parseInt(parts[1]!, 10);
    if (!Number.isFinite(iterations)) return false;
    const salt = fromBase64(parts[2]!);
    const expected = fromBase64(parts[3]!);
    const derived = await derive(plain, salt, iterations);
    if (derived.length !== expected.length) return false;
    let diff = 0;
    for (let i = 0; i < derived.length; i++) diff |= derived[i]! ^ expected[i]!;
    return diff === 0;
  } catch {
    return false;
  }
}
```

- [ ] **Step 2: Vitest config for Workers pool**

**Files:**
- Create: `apps/api/vitest.config.ts`

```ts
import { defineWorkersConfig } from '@cloudflare/vitest-pool-workers/config';

export default defineWorkersConfig({
  test: {
    poolOptions: {
      workers: {
        singleWorker: true,
        miniflare: {
          compatibilityDate: '2024-10-04',
          compatibilityFlags: ['nodejs_compat'],
          d1Databases: ['DB'],
          bindings: {
            ENVIRONMENT: 'test',
            JWT_SECRET: 'test-secret-do-not-use-in-prod-0123456789',
          },
        },
      },
    },
  },
});
```

- [ ] **Step 3: Run tests again — should pass**

Run: `pnpm --filter @crm/api test -- password.test.ts`

Expected: 4 tests pass.

### Task 3.7: TDD — JWT sign/verify (failing tests)

**Files:**
- Create: `apps/api/src/__tests__/unit/jwt.test.ts`

- [ ] **Step 1:**

```ts
import { describe, it, expect } from 'vitest';
import { signJwt, verifyJwt } from '../../lib/jwt.js';

const SECRET = 'test-secret-0123456789';

describe('jwt', () => {
  it('signs and verifies a valid token', async () => {
    const token = await signJwt({ sub: 'user-1', role: 'sale' }, SECRET, 60);
    const payload = await verifyJwt(token, SECRET);
    expect(payload.sub).toBe('user-1');
    expect(payload.role).toBe('sale');
  });

  it('rejects a token signed with a different secret', async () => {
    const token = await signJwt({ sub: 'user-1' }, SECRET, 60);
    await expect(verifyJwt(token, 'other-secret')).rejects.toThrow('Invalid signature');
  });

  it('rejects an expired token', async () => {
    const token = await signJwt({ sub: 'user-1' }, SECRET, -10);
    await expect(verifyJwt(token, SECRET)).rejects.toThrow('Token expired');
  });

  it('rejects a malformed token', async () => {
    await expect(verifyJwt('not.a.jwt', SECRET)).rejects.toThrow();
  });
});
```

- [ ] **Step 2: Run — expect fail**

Run: `pnpm --filter @crm/api test -- jwt.test.ts`

### Task 3.8: Implement jwt.ts

**Files:**
- Create: `apps/api/src/lib/jwt.ts`

- [ ] **Step 1:**

```ts
/**
 * Minimal HS256 JWT sign/verify using Web Crypto API.
 * Only supports the claims we actually use: sub, role, branchId, mustChangePassword, iat, exp.
 */

export interface JwtPayload {
  sub: string;
  role?: string;
  branchId?: string | null;
  mustChangePassword?: boolean;
  iat?: number;
  exp?: number;
}

function base64UrlEncode(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]!);
  return btoa(s).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
}

function base64UrlEncodeString(s: string): string {
  return base64UrlEncode(new TextEncoder().encode(s));
}

function base64UrlDecodeToString(s: string): string {
  const pad = s.length % 4 === 0 ? '' : '='.repeat(4 - (s.length % 4));
  const normalized = s.replace(/-/g, '+').replace(/_/g, '/') + pad;
  return atob(normalized);
}

async function importKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify'],
  );
}

export async function signJwt(
  payload: JwtPayload,
  secret: string,
  expiresInSeconds: number,
): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const fullPayload: JwtPayload = { ...payload, iat: now, exp: now + expiresInSeconds };
  const header = { alg: 'HS256', typ: 'JWT' };
  const encodedHeader = base64UrlEncodeString(JSON.stringify(header));
  const encodedPayload = base64UrlEncodeString(JSON.stringify(fullPayload));
  const signingInput = `${encodedHeader}.${encodedPayload}`;

  const key = await importKey(secret);
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(signingInput));
  const encodedSig = base64UrlEncode(new Uint8Array(sig));

  return `${signingInput}.${encodedSig}`;
}

export async function verifyJwt(token: string, secret: string): Promise<JwtPayload> {
  const parts = token.split('.');
  if (parts.length !== 3) throw new Error('Malformed token');
  const [encodedHeader, encodedPayload, encodedSig] = parts as [string, string, string];

  const key = await importKey(secret);
  const sigBytes = Uint8Array.from(base64UrlDecodeToString(encodedSig), (c) => c.charCodeAt(0));
  const ok = await crypto.subtle.verify(
    'HMAC',
    key,
    sigBytes,
    new TextEncoder().encode(`${encodedHeader}.${encodedPayload}`),
  );
  if (!ok) throw new Error('Invalid signature');

  const payload: JwtPayload = JSON.parse(base64UrlDecodeToString(encodedPayload));
  const now = Math.floor(Date.now() / 1000);
  if (payload.exp && payload.exp < now) throw new Error('Token expired');

  return payload;
}
```

- [ ] **Step 2: Run tests — expect green**

Run: `pnpm --filter @crm/api test -- jwt.test.ts`

Expected: 4 tests pass.

### Task 3.9: Auth middleware

**Files:**
- Create: `apps/api/src/middleware/requireAuth.ts`

- [ ] **Step 1:**

```ts
import type { Context, MiddlewareHandler } from 'hono';
import { getCookie } from 'hono/cookie';
import { verifyJwt } from '../lib/jwt.js';
import { UnauthorizedError } from '../lib/errors.js';
import type { CloudflareBindings, RequestContext } from '../env.js';
import { createDb } from '../lib/db.js';
import { users } from '@crm/db';
import { eq } from 'drizzle-orm';

export const AUTH_COOKIE = 'auth';

export const requireAuth: MiddlewareHandler<{
  Bindings: CloudflareBindings;
  Variables: RequestContext;
}> = async (c, next) => {
  const token = getCookie(c, AUTH_COOKIE);
  if (!token) throw new UnauthorizedError('Missing auth cookie');

  let payload: Awaited<ReturnType<typeof verifyJwt>>;
  try {
    payload = await verifyJwt(token, c.env.JWT_SECRET);
  } catch (e) {
    throw new UnauthorizedError(e instanceof Error ? e.message : 'Invalid token');
  }

  const db = createDb(c.env.DB);
  const row = await db.query.users.findFirst({ where: eq(users.id, payload.sub) });
  if (!row || !row.active) throw new UnauthorizedError('User inactive or missing');

  c.set('user', {
    id: row.id,
    username: row.username,
    role: row.role as RequestContext['user']['role'],
    branchId: row.branchId,
    mustChangePassword: row.mustChangePassword,
  });

  await next();
};

export function getUser(c: Context<{ Variables: RequestContext }>) {
  const user = c.get('user');
  if (!user) throw new UnauthorizedError();
  return user;
}
```

### Task 3.10: Role guard middleware

**Files:**
- Create: `apps/api/src/middleware/requireRole.ts`

- [ ] **Step 1:**

```ts
import type { MiddlewareHandler } from 'hono';
import { ForbiddenError, UnauthorizedError } from '../lib/errors.js';
import type { CloudflareBindings, RequestContext } from '../env.js';

type Role = NonNullable<RequestContext['user']>['role'];

export function requireRole(
  ...allowed: Role[]
): MiddlewareHandler<{ Bindings: CloudflareBindings; Variables: RequestContext }> {
  return async (c, next) => {
    const user = c.get('user');
    if (!user) throw new UnauthorizedError();
    if (!allowed.includes(user.role)) {
      throw new ForbiddenError(`Role ${user.role} not allowed; requires ${allowed.join('|')}`);
    }
    await next();
  };
}
```

### Task 3.11: App factory

**Files:**
- Create: `apps/api/src/app.ts`

- [ ] **Step 1:**

```ts
import { Hono } from 'hono';
import type { CloudflareBindings, RequestContext } from './env.js';
import { errorHandler } from './middleware/errorHandler.js';

export function createApp() {
  const app = new Hono<{ Bindings: CloudflareBindings; Variables: RequestContext }>();

  app.use('*', errorHandler);

  app.get('/api/v1/health', (c) => c.json({ ok: true, ts: Date.now() }));

  // Modules will be mounted here in later tasks:
  // app.route('/api/v1/auth', authRoutes);
  // app.route('/api/v1/users', usersRoutes);
  // ...

  app.notFound((c) => c.json({ error: { code: 'not_found', message: 'Route not found' } }, 404));

  return app;
}
```

### Task 3.12: Worker entry

**Files:**
- Create: `apps/api/src/index.ts`

- [ ] **Step 1:**

```ts
import { createApp } from './app.js';

const app = createApp();

export default {
  fetch: app.fetch,
  // scheduled handler added in sub-plan 2
};
```

### Task 3.13: Integration test helper

**Files:**
- Create: `apps/api/src/__tests__/helpers/testApp.ts`

- [ ] **Step 1:**

```ts
import { env, applyD1Migrations } from 'cloudflare:test';
import { createApp } from '../../app.js';
import { createDb } from '../../lib/db.js';
import { seedTest, type TestSeedResult } from '@crm/db/seeds/test';
import { hashPassword } from '../../lib/password.js';

export const TEST_PASSWORD = 'TestPass123';
let cachedHash: string | null = null;

export async function getTestPasswordHash(): Promise<string> {
  if (!cachedHash) cachedHash = await hashPassword(TEST_PASSWORD);
  return cachedHash;
}

export async function setupTestApp(): Promise<{
  app: ReturnType<typeof createApp>;
  env: typeof env;
  seeds: TestSeedResult;
}> {
  await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);
  const db = createDb(env.DB);
  const hash = await getTestPasswordHash();
  const seeds = await seedTest(db, { testPasswordHash: hash });
  const app = createApp();
  return { app, env, seeds };
}

/** Helper to call the app with a signed auth cookie for the given user id. */
export async function authedFetch(
  app: ReturnType<typeof createApp>,
  env: any,
  userId: string,
  input: string,
  init?: RequestInit,
): Promise<Response> {
  const { signJwt } = await import('../../lib/jwt.js');
  const token = await signJwt({ sub: userId }, env.JWT_SECRET, 3600);
  const headers = new Headers(init?.headers);
  headers.set('Cookie', `auth=${token}`);
  return app.fetch(
    new Request(`http://test.local${input}`, { ...init, headers }),
    env,
  );
}
```

- [ ] **Step 2: Extend vitest.config.ts to wire up migrations**

Modify `apps/api/vitest.config.ts`:

```ts
import { defineWorkersConfig } from '@cloudflare/vitest-pool-workers/config';
import path from 'node:path';
import { readFileSync, readdirSync } from 'node:fs';

const migrationsDir = path.resolve(__dirname, '../../packages/db/src/migrations');
const migrationFiles = readdirSync(migrationsDir)
  .filter((f) => f.endsWith('.sql'))
  .sort()
  .map((f) => ({ name: f, queries: readFileSync(path.join(migrationsDir, f), 'utf8').split(/;\s*\n/).filter(Boolean) }));

export default defineWorkersConfig({
  test: {
    poolOptions: {
      workers: {
        singleWorker: true,
        miniflare: {
          compatibilityDate: '2024-10-04',
          compatibilityFlags: ['nodejs_compat'],
          d1Databases: ['DB'],
          bindings: {
            ENVIRONMENT: 'test',
            JWT_SECRET: 'test-secret-do-not-use-in-prod-0123456789',
            TEST_MIGRATIONS: migrationFiles,
          },
        },
      },
    },
  },
});
```

### Task 3.14: TDD — health route integration test

**Files:**
- Create: `apps/api/src/__tests__/integration/health.test.ts`

- [ ] **Step 1:**

```ts
import { describe, it, expect } from 'vitest';
import { setupTestApp } from '../helpers/testApp.js';

describe('GET /api/v1/health', () => {
  it('returns ok:true', async () => {
    const { app, env } = await setupTestApp();
    const res = await app.fetch(new Request('http://test.local/api/v1/health'), env);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.ok).toBe(true);
    expect(typeof body.ts).toBe('number');
  });
});
```

- [ ] **Step 2: Run**

Run: `pnpm --filter @crm/api test -- health.test.ts`

Expected: PASS. If setup fails, fix migration loading until green.

### Task 3.15: Time helper

**Files:**
- Create: `apps/api/src/lib/time.ts`

- [ ] **Step 1:**

```ts
export const SECOND_MS = 1000;
export const MINUTE_MS = 60 * SECOND_MS;
export const HOUR_MS = 60 * MINUTE_MS;
export const DAY_MS = 24 * HOUR_MS;

export function now(): number {
  return Date.now();
}
```

### Task 3.16: Logger middleware (simple)

**Files:**
- Create: `apps/api/src/middleware/logger.ts`

- [ ] **Step 1:**

```ts
import type { MiddlewareHandler } from 'hono';

export const requestLogger: MiddlewareHandler = async (c, next) => {
  const start = Date.now();
  await next();
  const ms = Date.now() - start;
  // structured single-line log, parseable by `wrangler tail`
  console.log(
    JSON.stringify({
      t: new Date().toISOString(),
      method: c.req.method,
      path: new URL(c.req.url).pathname,
      status: c.res.status,
      ms,
    }),
  );
};
```

- [ ] **Step 2: Wire into app.ts** after `errorHandler`:

```ts
import { requestLogger } from './middleware/logger.js';
// ...
app.use('*', errorHandler);
app.use('*', requestLogger);
```

### Task 3.17: Local seed script

**Files:**
- Create: `apps/api/scripts/seed-local.ts`

- [ ] **Step 1:**

```ts
/**
 * Seeds the local D1 (via wrangler) with the minimal fixture.
 * Run: pnpm db:seed:local
 *
 * Uses wrangler d1 execute for a handful of pre-baked SQL because
 * seedMinimal needs a password hash that only Web Crypto produces,
 * so we just inline the statements with a pre-computed hash.
 *
 * To regenerate the hash, run:
 *   node -e "crypto.subtle.importKey(...)"
 * or temporarily uncomment the block below and run via tsx.
 */

import { execSync } from 'node:child_process';
import { hashPassword } from '../src/lib/password.js';

async function main() {
  const defaultPassword = 'ChangeMe123';
  const hash = await hashPassword(defaultPassword);

  const now = Date.now();
  const sql = [
    // branches
    ...['cs1', 'cs2', 'cs3', 'cs4', 'cs5', 'cs6'].map(
      (id, i) =>
        `INSERT OR IGNORE INTO branches (id, code, name, address, telegram_group_id, active, created_at, updated_at) VALUES ('${id}', 'CS${i + 1}', 'Việt Hùng - CS${i + 1}', NULL, NULL, 1, ${now}, ${now});`,
    ),
    // lead sources (abbreviated for script, full list in minimal.ts)
    `INSERT OR IGNORE INTO lead_sources (id, name, icon, sort_order, active) VALUES
      ('fb_ads', 'FB Ads', '📘', 1, 1),
      ('comment_fb', 'Comment FB', '💬', 2, 1),
      ('inbox_fb', 'Inbox FB', '📨', 3, 1),
      ('zalo', 'Zalo OA', '🟦', 4, 1),
      ('call_in', 'Gọi đến', '📞', 5, 1),
      ('website', 'Website', '🌐', 6, 1),
      ('referral', 'Giới thiệu', '🤝', 7, 1),
      ('tiktok', 'TikTok', '🎵', 8, 1),
      ('event', 'Sự kiện', '🎪', 9, 1),
      ('old_customer', 'Khách cũ sửa chữa', '🔧', 10, 1),
      ('carry_over', 'Chuyển tháng trước', '📅', 11, 1);`,
    // vehicle models
    `INSERT OR IGNORE INTO vehicle_models (id, name, category, base_price, active, sort_order) VALUES
      ('feliz-s', 'Feliz S', 'scooter', 29900000, 1, 1),
      ('feliz-2025', 'Feliz 2025', 'scooter', 32500000, 1, 2),
      ('evo-lite', 'Evo Lite', 'scooter', 22000000, 1, 3),
      ('evo-grand', 'Evo Grand', 'scooter', 25000000, 1, 4),
      ('evo-max', 'Evo Max', 'scooter', 27500000, 1, 5),
      ('klara-s', 'Klara S', 'scooter', 37000000, 1, 6),
      ('klara-a2', 'Klara A2', 'scooter', 34000000, 1, 7),
      ('vento-neo', 'Vento Neo', 'scooter', 56000000, 1, 8),
      ('theon-s', 'Theon S', 'motorbike', 72000000, 1, 9),
      ('tempest', 'Tempest', 'motorbike', 79000000, 1, 10);`,
    // super admin — id uses a fixed value for local dev convenience
    `INSERT OR IGNORE INTO users (id, username, password_hash, must_change_password, full_name, display_name, role, branch_id, telegram_chat_id, telegram_username, phone, active, created_at, updated_at) VALUES ('user_ceo_local', 'ceo', '${hash.replace(/'/g, "''")}', 1, 'CEO Việt Hùng', 'CEO Việt Hùng', 'super_admin', NULL, NULL, NULL, NULL, 1, ${now}, ${now});`,
  ];

  for (const stmt of sql) {
    // eslint-disable-next-line no-console
    console.log('> executing:', stmt.slice(0, 60) + '...');
    execSync(
      `wrangler d1 execute crm_vfvh --local --persist-to .wrangler/state --command ${JSON.stringify(stmt)}`,
      { stdio: 'inherit', cwd: new URL('..', import.meta.url).pathname },
    );
  }

  console.log('\n✅ Seeded. Login: ceo / ChangeMe123');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
```

### Task 3.18: Commit API scaffold

- [ ] **Step 1: Run all tests once**

Run: `pnpm --filter @crm/api test`

Expected: all tests pass (password, jwt, health).

- [ ] **Step 2: Typecheck**

Run: `pnpm --filter @crm/api typecheck`

Expected: no errors.

- [ ] **Step 3: Commit**

```bash
git add apps/api/
git commit -m "feat(api): scaffold Hono Worker with JWT, PBKDF2, middleware, health route"
```

---

## Phase 4 — Auth Module (tasks 4.1–4.10)

Goal: Working login/logout/me/change-password endpoints. TDD the login flow end-to-end. Sets the pattern every other module will copy.

### Task 4.1: Auth repo

**Files:**
- Create: `apps/api/src/modules/auth/repo.ts`

- [ ] **Step 1:**

```ts
import { eq } from 'drizzle-orm';
import { users, type UserRow } from '@crm/db';
import type { AppDb } from '../../lib/db.js';

export function createAuthRepo(db: AppDb) {
  return {
    async findByUsername(username: string): Promise<UserRow | undefined> {
      return db.query.users.findFirst({ where: eq(users.username, username) });
    },
    async findById(id: string): Promise<UserRow | undefined> {
      return db.query.users.findFirst({ where: eq(users.id, id) });
    },
    async updatePassword(id: string, passwordHash: string): Promise<void> {
      await db
        .update(users)
        .set({ passwordHash, mustChangePassword: false, updatedAt: Date.now() })
        .where(eq(users.id, id));
    },
  };
}

export type AuthRepo = ReturnType<typeof createAuthRepo>;
```

### Task 4.2: Auth service (pure, repo injected)

**Files:**
- Create: `apps/api/src/modules/auth/service.ts`

- [ ] **Step 1:**

```ts
import { UnauthorizedError, BadRequestError } from '../../lib/errors.js';
import { hashPassword, verifyPassword } from '../../lib/password.js';
import { signJwt } from '../../lib/jwt.js';
import type { AuthRepo } from './repo.js';
import type { LoginInput, ChangePasswordInput } from '@crm/shared/schemas';

export const JWT_EXPIRES_SECONDS = 7 * 24 * 60 * 60; // 7 days

export interface AuthServiceDeps {
  repo: AuthRepo;
  jwtSecret: string;
}

export interface LoginResult {
  token: string;
  user: {
    id: string;
    username: string;
    role: string;
    branchId: string | null;
    mustChangePassword: boolean;
    fullName: string;
    displayName: string;
  };
}

export async function loginService(deps: AuthServiceDeps, input: LoginInput): Promise<LoginResult> {
  const row = await deps.repo.findByUsername(input.username);
  if (!row || !row.active) throw new UnauthorizedError('Invalid username or password');

  const ok = await verifyPassword(input.password, row.passwordHash);
  if (!ok) throw new UnauthorizedError('Invalid username or password');

  const token = await signJwt(
    {
      sub: row.id,
      role: row.role,
      branchId: row.branchId,
      mustChangePassword: row.mustChangePassword,
    },
    deps.jwtSecret,
    JWT_EXPIRES_SECONDS,
  );

  return {
    token,
    user: {
      id: row.id,
      username: row.username,
      role: row.role,
      branchId: row.branchId,
      mustChangePassword: row.mustChangePassword,
      fullName: row.fullName,
      displayName: row.displayName,
    },
  };
}

export async function changePasswordService(
  deps: AuthServiceDeps,
  userId: string,
  input: ChangePasswordInput,
): Promise<void> {
  const row = await deps.repo.findById(userId);
  if (!row) throw new UnauthorizedError();
  const ok = await verifyPassword(input.oldPassword, row.passwordHash);
  if (!ok) throw new BadRequestError('Old password is incorrect');
  if (input.oldPassword === input.newPassword) {
    throw new BadRequestError('New password must be different from old password');
  }
  const newHash = await hashPassword(input.newPassword);
  await deps.repo.updatePassword(userId, newHash);
}
```

### Task 4.3: Auth routes

**Files:**
- Create: `apps/api/src/modules/auth/routes.ts`

- [ ] **Step 1:**

```ts
import { Hono } from 'hono';
import { setCookie, deleteCookie } from 'hono/cookie';
import { loginInputSchema, changePasswordInputSchema } from '@crm/shared/schemas';
import type { CloudflareBindings, RequestContext } from '../../env.js';
import { createDb } from '../../lib/db.js';
import { createAuthRepo } from './repo.js';
import { loginService, changePasswordService, JWT_EXPIRES_SECONDS } from './service.js';
import { requireAuth, AUTH_COOKIE, getUser } from '../../middleware/requireAuth.js';

export const authRoutes = new Hono<{
  Bindings: CloudflareBindings;
  Variables: RequestContext;
}>();

authRoutes.post('/login', async (c) => {
  const input = loginInputSchema.parse(await c.req.json());
  const repo = createAuthRepo(createDb(c.env.DB));
  const result = await loginService({ repo, jwtSecret: c.env.JWT_SECRET }, input);

  setCookie(c, AUTH_COOKIE, result.token, {
    httpOnly: true,
    secure: c.env.ENVIRONMENT !== 'development',
    sameSite: 'Strict',
    path: '/',
    maxAge: JWT_EXPIRES_SECONDS,
  });

  return c.json({ user: result.user });
});

authRoutes.post('/logout', (c) => {
  deleteCookie(c, AUTH_COOKIE, { path: '/' });
  return c.json({ ok: true });
});

authRoutes.get('/me', requireAuth, async (c) => {
  const u = getUser(c);
  const repo = createAuthRepo(createDb(c.env.DB));
  const row = await repo.findById(u.id);
  if (!row) return c.json({ error: { code: 'not_found', message: 'User not found' } }, 404);
  return c.json({
    user: {
      id: row.id,
      username: row.username,
      role: row.role,
      branchId: row.branchId,
      fullName: row.fullName,
      displayName: row.displayName,
      mustChangePassword: row.mustChangePassword,
      telegramChatId: row.telegramChatId,
    },
  });
});

authRoutes.post('/change-password', requireAuth, async (c) => {
  const u = getUser(c);
  const input = changePasswordInputSchema.parse(await c.req.json());
  const repo = createAuthRepo(createDb(c.env.DB));
  await changePasswordService({ repo, jwtSecret: c.env.JWT_SECRET }, u.id, input);
  return c.json({ ok: true });
});
```

### Task 4.4: Mount auth routes in app factory

**Files:**
- Modify: `apps/api/src/app.ts`

- [ ] **Step 1: Add import + mount before notFound**

```ts
import { authRoutes } from './modules/auth/routes.js';
// ...inside createApp(), before app.notFound:
app.route('/api/v1/auth', authRoutes);
```

### Task 4.5: TDD — login happy path integration test

**Files:**
- Create: `apps/api/src/__tests__/integration/auth.test.ts`

- [ ] **Step 1:**

```ts
import { describe, it, expect, beforeAll } from 'vitest';
import { setupTestApp, TEST_PASSWORD } from '../helpers/testApp.js';
import type { TestSeedResult } from '@crm/db/seeds/test';

describe('POST /api/v1/auth/login', () => {
  let app: Awaited<ReturnType<typeof setupTestApp>>['app'];
  let env: Awaited<ReturnType<typeof setupTestApp>>['env'];
  let seeds: TestSeedResult;

  beforeAll(async () => {
    const s = await setupTestApp();
    app = s.app;
    env = s.env;
    seeds = s.seeds;
  });

  it('returns user and sets auth cookie on valid credentials', async () => {
    const res = await app.fetch(
      new Request('http://test.local/api/v1/auth/login', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ username: seeds.marketing.username, password: TEST_PASSWORD }),
      }),
      env,
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.user.username).toBe(seeds.marketing.username);
    expect(body.user.role).toBe('marketing');
    expect(body.user.mustChangePassword).toBe(false);
    const setCookie = res.headers.get('set-cookie') ?? '';
    expect(setCookie).toMatch(/^auth=.+/);
    expect(setCookie).toMatch(/HttpOnly/);
    expect(setCookie).toMatch(/SameSite=Strict/);
  });

  it('rejects invalid password with 401', async () => {
    const res = await app.fetch(
      new Request('http://test.local/api/v1/auth/login', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ username: seeds.marketing.username, password: 'wrong' }),
      }),
      env,
    );
    expect(res.status).toBe(401);
  });

  it('rejects unknown username with 401', async () => {
    const res = await app.fetch(
      new Request('http://test.local/api/v1/auth/login', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ username: 'nobody', password: 'whatever' }),
      }),
      env,
    );
    expect(res.status).toBe(401);
  });

  it('rejects invalid input shape with 400', async () => {
    const res = await app.fetch(
      new Request('http://test.local/api/v1/auth/login', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ username: '', password: '' }),
      }),
      env,
    );
    expect(res.status).toBe(400);
  });
});
```

- [ ] **Step 2: Run — should pass**

Run: `pnpm --filter @crm/api test -- auth.test.ts`

Expected: 4 tests pass.

### Task 4.6: TDD — /me and /change-password integration tests

**Files:**
- Modify: `apps/api/src/__tests__/integration/auth.test.ts` (append)

- [ ] **Step 1: Append two describe blocks**

```ts
import { authedFetch } from '../helpers/testApp.js';

describe('GET /api/v1/auth/me', () => {
  it('returns current user when cookie is valid', async () => {
    const { app, env, seeds } = await setupTestApp();
    const res = await authedFetch(app, env, seeds.saleCs1A.id, '/api/v1/auth/me');
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.user.username).toBe('linh.cs1');
    expect(body.user.role).toBe('sale');
    expect(body.user.branchId).toBe('cs1');
  });

  it('returns 401 without cookie', async () => {
    const { app, env } = await setupTestApp();
    const res = await app.fetch(new Request('http://test.local/api/v1/auth/me'), env);
    expect(res.status).toBe(401);
  });
});

describe('POST /api/v1/auth/change-password', () => {
  it('rejects if old password wrong', async () => {
    const { app, env, seeds } = await setupTestApp();
    const res = await authedFetch(app, env, seeds.saleCs1A.id, '/api/v1/auth/change-password', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ oldPassword: 'wrong', newPassword: 'NewPass123' }),
    });
    expect(res.status).toBe(400);
  });

  it('rejects if new equals old', async () => {
    const { app, env, seeds } = await setupTestApp();
    const res = await authedFetch(app, env, seeds.saleCs1A.id, '/api/v1/auth/change-password', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ oldPassword: TEST_PASSWORD, newPassword: TEST_PASSWORD }),
    });
    expect(res.status).toBe(400);
  });

  it('changes password and clears mustChangePassword', async () => {
    const { app, env, seeds } = await setupTestApp();
    const res = await authedFetch(app, env, seeds.saleCs1A.id, '/api/v1/auth/change-password', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ oldPassword: TEST_PASSWORD, newPassword: 'Brand-NewPass123' }),
    });
    expect(res.status).toBe(200);

    // Verify login with new password works
    const loginRes = await app.fetch(
      new Request('http://test.local/api/v1/auth/login', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ username: 'linh.cs1', password: 'Brand-NewPass123' }),
      }),
      env,
    );
    expect(loginRes.status).toBe(200);
    const body = await loginRes.json();
    expect(body.user.mustChangePassword).toBe(false);
  });
});
```

- [ ] **Step 2: Run tests**

Run: `pnpm --filter @crm/api test -- auth.test.ts`

Expected: all tests pass.

### Task 4.7: Commit auth module

- [ ] **Step 1:**

```bash
git add apps/api/src/modules/auth/ apps/api/src/app.ts apps/api/src/__tests__/integration/auth.test.ts
git commit -m "feat(api): auth module with login/logout/me/change-password"
```

---

## Phase 5 — Users, Branches, Customers modules (tasks 5.1–5.16)

Goal: CRUD endpoints for users (with role-based constraints), branches, and customers lookup. Set the RBAC enforcement pattern.

### Task 5.1: Branches repo + service + routes

**Files:**
- Create: `apps/api/src/modules/branches/repo.ts`
- Create: `apps/api/src/modules/branches/service.ts`
- Create: `apps/api/src/modules/branches/routes.ts`

- [ ] **Step 1: repo.ts**

```ts
import { eq } from 'drizzle-orm';
import { branches, type BranchRow, type BranchInsert } from '@crm/db';
import type { AppDb } from '../../lib/db.js';

export function createBranchesRepo(db: AppDb) {
  return {
    async list(): Promise<BranchRow[]> {
      return db.select().from(branches);
    },
    async getById(id: string): Promise<BranchRow | undefined> {
      return db.query.branches.findFirst({ where: eq(branches.id, id) });
    },
    async create(row: BranchInsert): Promise<BranchRow> {
      await db.insert(branches).values(row);
      const created = await db.query.branches.findFirst({ where: eq(branches.id, row.id) });
      if (!created) throw new Error('Insert failed');
      return created;
    },
    async update(id: string, patch: Partial<BranchInsert>): Promise<void> {
      await db.update(branches).set({ ...patch, updatedAt: Date.now() }).where(eq(branches.id, id));
    },
  };
}
```

- [ ] **Step 2: service.ts**

```ts
import { newId } from '@crm/shared/utils/ulid';
import { NotFoundError } from '../../lib/errors.js';
import type { createBranchesRepo } from './repo.js';

export interface BranchesServiceDeps {
  repo: ReturnType<typeof createBranchesRepo>;
}

export async function listBranchesService(deps: BranchesServiceDeps) {
  return deps.repo.list();
}

export async function createBranchService(
  deps: BranchesServiceDeps,
  input: { code: string; name: string; address?: string | null; telegramGroupId?: string | null },
) {
  const now = Date.now();
  return deps.repo.create({
    id: newId(),
    code: input.code,
    name: input.name,
    address: input.address ?? null,
    telegramGroupId: input.telegramGroupId ?? null,
    active: true,
    createdAt: now,
    updatedAt: now,
  });
}

export async function updateBranchService(
  deps: BranchesServiceDeps,
  id: string,
  patch: { name?: string; address?: string | null; telegramGroupId?: string | null; active?: boolean },
) {
  const existing = await deps.repo.getById(id);
  if (!existing) throw new NotFoundError('Branch not found');
  await deps.repo.update(id, patch);
}
```

- [ ] **Step 3: routes.ts**

```ts
import { Hono } from 'hono';
import { z } from 'zod';
import type { CloudflareBindings, RequestContext } from '../../env.js';
import { requireAuth } from '../../middleware/requireAuth.js';
import { requireRole } from '../../middleware/requireRole.js';
import { createDb } from '../../lib/db.js';
import { createBranchesRepo } from './repo.js';
import { listBranchesService, createBranchService, updateBranchService } from './service.js';

const createInput = z.object({
  code: z.string().min(2).max(10),
  name: z.string().min(1).max(100),
  address: z.string().max(200).nullable().optional(),
  telegramGroupId: z.string().nullable().optional(),
});

const updateInput = z.object({
  name: z.string().min(1).max(100).optional(),
  address: z.string().max(200).nullable().optional(),
  telegramGroupId: z.string().nullable().optional(),
  active: z.boolean().optional(),
});

export const branchesRoutes = new Hono<{ Bindings: CloudflareBindings; Variables: RequestContext }>();

branchesRoutes.get('/', requireAuth, async (c) => {
  const repo = createBranchesRepo(createDb(c.env.DB));
  const rows = await listBranchesService({ repo });
  return c.json({ branches: rows });
});

branchesRoutes.post('/', requireAuth, requireRole('super_admin'), async (c) => {
  const input = createInput.parse(await c.req.json());
  const repo = createBranchesRepo(createDb(c.env.DB));
  const row = await createBranchService({ repo }, input);
  return c.json({ branch: row }, 201);
});

branchesRoutes.patch('/:id', requireAuth, requireRole('super_admin'), async (c) => {
  const id = c.req.param('id');
  const input = updateInput.parse(await c.req.json());
  const repo = createBranchesRepo(createDb(c.env.DB));
  await updateBranchService({ repo }, id, input);
  return c.json({ ok: true });
});
```

- [ ] **Step 4: Mount in app.ts**

```ts
import { branchesRoutes } from './modules/branches/routes.js';
// ...
app.route('/api/v1/branches', branchesRoutes);
```

### Task 5.2: Integration test for branches

**Files:**
- Create: `apps/api/src/__tests__/integration/branches.test.ts`

- [ ] **Step 1:**

```ts
import { describe, it, expect } from 'vitest';
import { setupTestApp, authedFetch } from '../helpers/testApp.js';

describe('branches', () => {
  it('GET /branches returns seeded 6 branches for any authed user', async () => {
    const { app, env, seeds } = await setupTestApp();
    const res = await authedFetch(app, env, seeds.saleCs1A.id, '/api/v1/branches');
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.branches).toHaveLength(6);
  });

  it('POST /branches as sale is forbidden', async () => {
    const { app, env, seeds } = await setupTestApp();
    const res = await authedFetch(app, env, seeds.saleCs1A.id, '/api/v1/branches', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ code: 'CS7', name: 'New branch' }),
    });
    expect(res.status).toBe(403);
  });

  it('POST /branches as super_admin creates a branch', async () => {
    const { app, env, seeds } = await setupTestApp();
    const res = await authedFetch(app, env, seeds.superAdmin.id, '/api/v1/branches', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ code: 'CS7', name: 'New branch' }),
    });
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.branch.code).toBe('CS7');
  });
});
```

- [ ] **Step 2: Run + verify green.**

### Task 5.3: Users access guards

**Files:**
- Create: `apps/api/src/modules/users/access.ts`

- [ ] **Step 1:**

```ts
import { ForbiddenError } from '../../lib/errors.js';

interface Actor {
  id: string;
  role: 'super_admin' | 'admin' | 'marketing' | 'sale';
  branchId: string | null;
}

interface TargetUser {
  id: string;
  role: string;
  branchId: string | null;
}

/**
 * Who may CREATE a user of a given (role, branchId)?
 * - super_admin: anyone
 * - admin: only sale users within their own branch
 * - marketing, sale: never
 */
export function assertCanCreateUser(
  actor: Actor,
  target: { role: string; branchId: string | null },
): void {
  if (actor.role === 'super_admin') return;
  if (actor.role === 'admin') {
    if (target.role !== 'sale') throw new ForbiddenError('Admin can only create sale users');
    if (target.branchId !== actor.branchId)
      throw new ForbiddenError('Admin can only create users in own branch');
    return;
  }
  throw new ForbiddenError('Not allowed to create users');
}

/**
 * Who may EDIT / RESET PASSWORD / DEACTIVATE a given target user?
 */
export function assertCanManageUser(actor: Actor, target: TargetUser): void {
  if (actor.role === 'super_admin') return;
  if (actor.role === 'admin') {
    if (target.role !== 'sale')
      throw new ForbiddenError('Admin can only manage sale users');
    if (target.branchId !== actor.branchId)
      throw new ForbiddenError('Admin can only manage users in own branch');
    return;
  }
  throw new ForbiddenError('Not allowed to manage users');
}
```

### Task 5.4: Users repo

**Files:**
- Create: `apps/api/src/modules/users/repo.ts`

- [ ] **Step 1:**

```ts
import { and, eq, sql, inArray } from 'drizzle-orm';
import { users, leads, type UserRow, type UserInsert } from '@crm/db';
import type { AppDb } from '../../lib/db.js';

export function createUsersRepo(db: AppDb) {
  return {
    async list(filters: { role?: string; branchId?: string; active?: boolean }) {
      const clauses = [];
      if (filters.role) clauses.push(eq(users.role, filters.role));
      if (filters.branchId) clauses.push(eq(users.branchId, filters.branchId));
      if (filters.active !== undefined) clauses.push(eq(users.active, filters.active));
      const rows = await db
        .select()
        .from(users)
        .where(clauses.length ? and(...clauses) : undefined);
      return rows;
    },
    async getById(id: string): Promise<UserRow | undefined> {
      return db.query.users.findFirst({ where: eq(users.id, id) });
    },
    async getByUsername(username: string): Promise<UserRow | undefined> {
      return db.query.users.findFirst({ where: eq(users.username, username) });
    },
    async create(row: UserInsert): Promise<UserRow> {
      await db.insert(users).values(row);
      const created = await db.query.users.findFirst({ where: eq(users.id, row.id) });
      if (!created) throw new Error('Insert failed');
      return created;
    },
    async update(id: string, patch: Partial<UserInsert>): Promise<void> {
      await db.update(users).set({ ...patch, updatedAt: Date.now() }).where(eq(users.id, id));
    },
    async softDelete(id: string): Promise<void> {
      await db.update(users).set({ active: false, updatedAt: Date.now() }).where(eq(users.id, id));
    },
    async salesWithLoad(): Promise<
      Array<{ id: string; displayName: string; branchId: string | null; activeLeadCount: number }>
    > {
      // Count leads that are not terminal (purchased/lost) for each active sale
      const saleRows = await db
        .select({ id: users.id, displayName: users.displayName, branchId: users.branchId })
        .from(users)
        .where(and(eq(users.role, 'sale'), eq(users.active, true)));

      if (saleRows.length === 0) return [];

      const saleIds = saleRows.map((r) => r.id);
      const counts = await db
        .select({
          saleId: leads.assignedSaleId,
          count: sql<number>`COUNT(*)`.as('count'),
        })
        .from(leads)
        .where(
          and(
            inArray(leads.assignedSaleId, saleIds),
            sql`${leads.status} NOT IN ('purchased','lost')`,
          ),
        )
        .groupBy(leads.assignedSaleId);

      const countBySaleId = new Map(counts.map((c) => [c.saleId, Number(c.count)]));
      return saleRows.map((r) => ({
        id: r.id,
        displayName: r.displayName,
        branchId: r.branchId,
        activeLeadCount: countBySaleId.get(r.id) ?? 0,
      }));
    },
  };
}

export type UsersRepo = ReturnType<typeof createUsersRepo>;
```

### Task 5.5: Users service

**Files:**
- Create: `apps/api/src/modules/users/service.ts`

- [ ] **Step 1:**

```ts
import { newId } from '@crm/shared/utils/ulid';
import { ConflictError, NotFoundError } from '../../lib/errors.js';
import { hashPassword } from '../../lib/password.js';
import { assertCanCreateUser, assertCanManageUser } from './access.js';
import type { UsersRepo } from './repo.js';
import type { CreateUserInput } from '@crm/shared/schemas';

type Actor = Parameters<typeof assertCanCreateUser>[0];

export interface UsersServiceDeps {
  repo: UsersRepo;
}

export async function createUserService(
  deps: UsersServiceDeps,
  actor: Actor,
  input: CreateUserInput,
) {
  assertCanCreateUser(actor, { role: input.role, branchId: input.branchId });

  const existing = await deps.repo.getByUsername(input.username);
  if (existing) throw new ConflictError('Username already taken');

  const now = Date.now();
  const passwordHash = await hashPassword(input.password);

  return deps.repo.create({
    id: newId(),
    username: input.username,
    passwordHash,
    mustChangePassword: true,
    fullName: input.fullName,
    displayName: input.displayName,
    role: input.role,
    branchId: input.branchId,
    telegramChatId: null,
    telegramUsername: null,
    phone: input.phone ?? null,
    active: true,
    createdAt: now,
    updatedAt: now,
  });
}

export async function updateUserService(
  deps: UsersServiceDeps,
  actor: Actor,
  targetId: string,
  patch: { fullName?: string; displayName?: string; phone?: string | null; branchId?: string | null; active?: boolean },
) {
  const target = await deps.repo.getById(targetId);
  if (!target) throw new NotFoundError('User not found');
  assertCanManageUser(actor, { id: target.id, role: target.role, branchId: target.branchId });
  await deps.repo.update(targetId, patch);
}

export async function resetPasswordService(
  deps: UsersServiceDeps,
  actor: Actor,
  targetId: string,
  newPassword: string,
) {
  const target = await deps.repo.getById(targetId);
  if (!target) throw new NotFoundError('User not found');
  assertCanManageUser(actor, { id: target.id, role: target.role, branchId: target.branchId });
  const passwordHash = await hashPassword(newPassword);
  await deps.repo.update(targetId, { passwordHash, mustChangePassword: true });
}

export async function listUsersService(
  deps: UsersServiceDeps,
  filters: { role?: string; branchId?: string; active?: boolean },
) {
  return deps.repo.list(filters);
}

export async function salesWithLoadService(deps: UsersServiceDeps) {
  return deps.repo.salesWithLoad();
}
```

### Task 5.6: Users routes

**Files:**
- Create: `apps/api/src/modules/users/routes.ts`

- [ ] **Step 1:**

```ts
import { Hono } from 'hono';
import { z } from 'zod';
import {
  createUserInputSchema,
  updateUserInputSchema,
  resetPasswordInputSchema,
} from '@crm/shared/schemas';
import type { CloudflareBindings, RequestContext } from '../../env.js';
import { requireAuth } from '../../middleware/requireAuth.js';
import { requireRole } from '../../middleware/requireRole.js';
import { getUser } from '../../middleware/requireAuth.js';
import { createDb } from '../../lib/db.js';
import { createUsersRepo } from './repo.js';
import {
  createUserService,
  updateUserService,
  resetPasswordService,
  listUsersService,
  salesWithLoadService,
} from './service.js';

const listQuerySchema = z.object({
  role: z.enum(['super_admin', 'admin', 'marketing', 'sale']).optional(),
  branchId: z.string().optional(),
  active: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => (v === undefined ? undefined : v === 'true')),
});

export const usersRoutes = new Hono<{ Bindings: CloudflareBindings; Variables: RequestContext }>();

usersRoutes.use('*', requireAuth);

usersRoutes.get('/', requireRole('super_admin', 'admin', 'marketing'), async (c) => {
  const query = listQuerySchema.parse(Object.fromEntries(new URL(c.req.url).searchParams));
  const repo = createUsersRepo(createDb(c.env.DB));
  const rows = await listUsersService({ repo }, query);
  // Strip password hash before returning
  const stripped = rows.map(({ passwordHash: _ph, ...rest }) => rest);
  return c.json({ users: stripped });
});

usersRoutes.get('/sales-with-load', requireRole('super_admin', 'admin', 'marketing'), async (c) => {
  const repo = createUsersRepo(createDb(c.env.DB));
  const sales = await salesWithLoadService({ repo });
  return c.json({ sales });
});

usersRoutes.post('/', requireRole('super_admin', 'admin'), async (c) => {
  const actor = getUser(c);
  const input = createUserInputSchema.parse(await c.req.json());
  const repo = createUsersRepo(createDb(c.env.DB));
  const row = await createUserService({ repo }, actor, input);
  const { passwordHash: _ph, ...pub } = row;
  return c.json({ user: pub }, 201);
});

usersRoutes.patch('/:id', requireRole('super_admin', 'admin'), async (c) => {
  const actor = getUser(c);
  const id = c.req.param('id');
  const patch = updateUserInputSchema.parse(await c.req.json());
  const repo = createUsersRepo(createDb(c.env.DB));
  await updateUserService({ repo }, actor, id, patch);
  return c.json({ ok: true });
});

usersRoutes.post('/:id/reset-password', requireRole('super_admin', 'admin'), async (c) => {
  const actor = getUser(c);
  const id = c.req.param('id');
  const { newPassword } = resetPasswordInputSchema.parse(await c.req.json());
  const repo = createUsersRepo(createDb(c.env.DB));
  await resetPasswordService({ repo }, actor, id, newPassword);
  return c.json({ ok: true });
});
```

- [ ] **Step 2: Mount in app.ts**

```ts
import { usersRoutes } from './modules/users/routes.js';
app.route('/api/v1/users', usersRoutes);
```

### Task 5.7: TDD — users integration tests

**Files:**
- Create: `apps/api/src/__tests__/integration/users.test.ts`

- [ ] **Step 1:**

```ts
import { describe, it, expect } from 'vitest';
import { setupTestApp, authedFetch } from '../helpers/testApp.js';

describe('users', () => {
  it('super_admin creates a marketing user', async () => {
    const { app, env, seeds } = await setupTestApp();
    const res = await authedFetch(app, env, seeds.superAdmin.id, '/api/v1/users', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        username: 'mkt.new',
        password: 'ValidPass123',
        fullName: 'MKT New',
        displayName: 'MKT New',
        role: 'marketing',
        branchId: null,
      }),
    });
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.user.mustChangePassword).toBe(true);
  });

  it('admin cs1 can create a sale user in cs1', async () => {
    const { app, env, seeds } = await setupTestApp();
    const res = await authedFetch(app, env, seeds.adminCs1.id, '/api/v1/users', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        username: 'sale.new.cs1',
        password: 'ValidPass123',
        fullName: 'Sale New',
        displayName: 'Sale New - CS1',
        role: 'sale',
        branchId: 'cs1',
      }),
    });
    expect(res.status).toBe(201);
  });

  it('admin cs1 cannot create a sale in cs2', async () => {
    const { app, env, seeds } = await setupTestApp();
    const res = await authedFetch(app, env, seeds.adminCs1.id, '/api/v1/users', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        username: 'sale.new.cs2',
        password: 'ValidPass123',
        fullName: 'Sale New',
        displayName: 'Sale New - CS2',
        role: 'sale',
        branchId: 'cs2',
      }),
    });
    expect(res.status).toBe(403);
  });

  it('admin cs1 cannot create a marketing user', async () => {
    const { app, env, seeds } = await setupTestApp();
    const res = await authedFetch(app, env, seeds.adminCs1.id, '/api/v1/users', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        username: 'mkt.sneaky',
        password: 'ValidPass123',
        fullName: 'Sneaky',
        displayName: 'Sneaky',
        role: 'marketing',
        branchId: null,
      }),
    });
    expect(res.status).toBe(403);
  });

  it('rejects duplicate username', async () => {
    const { app, env, seeds } = await setupTestApp();
    const res = await authedFetch(app, env, seeds.superAdmin.id, '/api/v1/users', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        username: 'linh.cs1', // already seeded
        password: 'ValidPass123',
        fullName: 'Dup',
        displayName: 'Dup',
        role: 'sale',
        branchId: 'cs1',
      }),
    });
    expect(res.status).toBe(409);
  });

  it('GET /users/sales-with-load returns all active sales with counts', async () => {
    const { app, env, seeds } = await setupTestApp();
    const res = await authedFetch(
      app,
      env,
      seeds.marketing.id,
      '/api/v1/users/sales-with-load',
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.sales.length).toBeGreaterThanOrEqual(3);
    const linh = body.sales.find((s: any) => s.id === seeds.saleCs1A.id);
    expect(linh).toBeDefined();
    expect(linh.activeLeadCount).toBe(1); // seeded lead
  });

  it('sale cannot create users', async () => {
    const { app, env, seeds } = await setupTestApp();
    const res = await authedFetch(app, env, seeds.saleCs1A.id, '/api/v1/users', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        username: 'hack',
        password: 'ValidPass123',
        fullName: 'hack',
        displayName: 'hack',
        role: 'sale',
        branchId: 'cs1',
      }),
    });
    expect(res.status).toBe(403);
  });
});
```

- [ ] **Step 2: Run**

Run: `pnpm --filter @crm/api test -- users.test.ts`

Expected: all 7 pass.

### Task 5.8: Commit users + branches

- [ ] **Step 1:**

```bash
git add apps/api/src/modules/branches/ apps/api/src/modules/users/ apps/api/src/app.ts apps/api/src/__tests__/integration/branches.test.ts apps/api/src/__tests__/integration/users.test.ts
git commit -m "feat(api): users and branches modules with role-scoped RBAC"
```

### Task 5.9: Customers repo + service + routes

**Files:**
- Create: `apps/api/src/modules/customers/repo.ts`
- Create: `apps/api/src/modules/customers/service.ts`
- Create: `apps/api/src/modules/customers/routes.ts`

- [ ] **Step 1: repo.ts**

```ts
import { eq } from 'drizzle-orm';
import { customers, leads, type CustomerRow, type CustomerInsert } from '@crm/db';
import type { AppDb } from '../../lib/db.js';

export function createCustomersRepo(db: AppDb) {
  return {
    async findByPhone(phone: string): Promise<CustomerRow | undefined> {
      return db.query.customers.findFirst({ where: eq(customers.phone, phone) });
    },
    async getById(id: string): Promise<CustomerRow | undefined> {
      return db.query.customers.findFirst({ where: eq(customers.id, id) });
    },
    async upsertByPhone(
      phone: string,
      defaults: Omit<CustomerInsert, 'id' | 'phone'>,
      newId: string,
    ): Promise<{ customer: CustomerRow; isNew: boolean }> {
      const existing = await db.query.customers.findFirst({ where: eq(customers.phone, phone) });
      if (existing) {
        await db
          .update(customers)
          .set({ lastSeenAt: defaults.lastSeenAt, updatedAt: Date.now() })
          .where(eq(customers.id, existing.id));
        const refreshed = await db.query.customers.findFirst({ where: eq(customers.id, existing.id) });
        return { customer: refreshed!, isNew: false };
      }
      await db.insert(customers).values({ id: newId, phone, ...defaults });
      const created = await db.query.customers.findFirst({ where: eq(customers.id, newId) });
      return { customer: created!, isNew: true };
    },
    async listLeadsForCustomer(customerId: string) {
      return db.select().from(leads).where(eq(leads.customerId, customerId));
    },
    async incrementLeadCount(customerId: string): Promise<void> {
      const row = await db.query.customers.findFirst({ where: eq(customers.id, customerId) });
      if (!row) return;
      await db
        .update(customers)
        .set({ totalLeads: row.totalLeads + 1, updatedAt: Date.now() })
        .where(eq(customers.id, customerId));
    },
    async markPurchased(customerId: string): Promise<void> {
      await db
        .update(customers)
        .set({ hasPurchased: true, updatedAt: Date.now() })
        .where(eq(customers.id, customerId));
    },
  };
}

export type CustomersRepo = ReturnType<typeof createCustomersRepo>;
```

- [ ] **Step 2: service.ts**

```ts
import type { CustomersRepo } from './repo.js';

export interface CustomersServiceDeps {
  repo: CustomersRepo;
}

export async function findByPhoneService(deps: CustomersServiceDeps, phone: string) {
  const customer = await deps.repo.findByPhone(phone);
  if (!customer) return { customer: null, leads: [] };
  const leads = await deps.repo.listLeadsForCustomer(customer.id);
  return { customer, leads };
}
```

- [ ] **Step 3: routes.ts**

```ts
import { Hono } from 'hono';
import { lookupByPhoneInputSchema } from '@crm/shared/schemas';
import type { CloudflareBindings, RequestContext } from '../../env.js';
import { requireAuth } from '../../middleware/requireAuth.js';
import { createDb } from '../../lib/db.js';
import { createCustomersRepo } from './repo.js';
import { findByPhoneService } from './service.js';

export const customersRoutes = new Hono<{
  Bindings: CloudflareBindings;
  Variables: RequestContext;
}>();

customersRoutes.use('*', requireAuth);

customersRoutes.get('/by-phone', async (c) => {
  const phoneRaw = c.req.query('phone');
  if (!phoneRaw) return c.json({ error: { code: 'bad_request', message: 'phone required' } }, 400);
  const { phone } = lookupByPhoneInputSchema.parse({ phone: phoneRaw });
  const repo = createCustomersRepo(createDb(c.env.DB));
  const result = await findByPhoneService({ repo }, phone);
  return c.json(result);
});
```

- [ ] **Step 4: Mount in app.ts**

```ts
import { customersRoutes } from './modules/customers/routes.js';
app.route('/api/v1/customers', customersRoutes);
```

### Task 5.10: Integration test — customers/by-phone

**Files:**
- Create: `apps/api/src/__tests__/integration/customers.test.ts`

- [ ] **Step 1:**

```ts
import { describe, it, expect } from 'vitest';
import { setupTestApp, authedFetch } from '../helpers/testApp.js';

describe('customers', () => {
  it('returns null for unknown phone', async () => {
    const { app, env, seeds } = await setupTestApp();
    const res = await authedFetch(
      app,
      env,
      seeds.marketing.id,
      '/api/v1/customers/by-phone?phone=0912345678',
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.customer).toBeNull();
  });

  it('returns existing customer with their leads history', async () => {
    const { app, env, seeds } = await setupTestApp();
    const res = await authedFetch(
      app,
      env,
      seeds.marketing.id,
      '/api/v1/customers/by-phone?phone=0985880986',
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.customer).toBeDefined();
    expect(body.customer.phone).toBe('+84985880986');
    expect(body.leads).toHaveLength(1);
  });

  it('normalizes different phone formats to the same lookup', async () => {
    const { app, env, seeds } = await setupTestApp();
    for (const phone of ['0985880986', '+84985880986', '84 985 880 986']) {
      const res = await authedFetch(
        app,
        env,
        seeds.marketing.id,
        `/api/v1/customers/by-phone?phone=${encodeURIComponent(phone)}`,
      );
      const body = await res.json();
      expect(body.customer?.phone).toBe('+84985880986');
    }
  });
});
```

### Task 5.11: Run customers tests

- [ ] **Step 1:**

Run: `pnpm --filter @crm/api test -- customers.test.ts`

Expected: all 3 pass.

### Task 5.12: Commit customers module

- [ ] **Step 1:**

```bash
git add apps/api/src/modules/customers/ apps/api/src/app.ts apps/api/src/__tests__/integration/customers.test.ts
git commit -m "feat(api): customers module with phone lookup and dup detection"
```

---

## Phase 6 — Leads module (core) (tasks 6.1–6.24)

Goal: Full CRUD + assign + accept + status change + note + priority + close-purchase + activities + list with role scoping + duplicate handling. This is the most complex module in sub-plan 1 — TDD every access boundary and every status transition.

### Task 6.1: Leads access guards — UNIT TDD first

**Files:**
- Create: `apps/api/src/__tests__/unit/leads.access.test.ts`

- [ ] **Step 1: Write failing tests**

```ts
import { describe, it, expect } from 'vitest';
import {
  canViewLead,
  canEditLeadInfo,
  canChangeStatus,
  canClosePurchase,
  canAssign,
} from '../../modules/leads/access.js';

const superAdmin = { id: 'u-super', role: 'super_admin' as const, branchId: null };
const marketing = { id: 'u-mkt', role: 'marketing' as const, branchId: null };
const adminCs1 = { id: 'u-admin1', role: 'admin' as const, branchId: 'cs1' };
const adminCs2 = { id: 'u-admin2', role: 'admin' as const, branchId: 'cs2' };
const saleCs1A = { id: 'u-sale-1a', role: 'sale' as const, branchId: 'cs1' };
const saleCs1B = { id: 'u-sale-1b', role: 'sale' as const, branchId: 'cs1' };

const leadCs1OwnedBySale1A = {
  branchId: 'cs1',
  assignedSaleId: 'u-sale-1a',
};
const leadCs2Unassigned = {
  branchId: 'cs2',
  assignedSaleId: null,
};

describe('leads access', () => {
  describe('canViewLead', () => {
    it('super_admin sees all', () => {
      expect(canViewLead(superAdmin, leadCs1OwnedBySale1A)).toBe(true);
      expect(canViewLead(superAdmin, leadCs2Unassigned)).toBe(true);
    });
    it('marketing sees all', () => {
      expect(canViewLead(marketing, leadCs1OwnedBySale1A)).toBe(true);
    });
    it('admin sees all (read full across branches)', () => {
      expect(canViewLead(adminCs1, leadCs2Unassigned)).toBe(true);
    });
    it('sale sees only own leads', () => {
      expect(canViewLead(saleCs1A, leadCs1OwnedBySale1A)).toBe(true);
      expect(canViewLead(saleCs1B, leadCs1OwnedBySale1A)).toBe(false);
      expect(canViewLead(saleCs1A, leadCs2Unassigned)).toBe(false);
    });
  });

  describe('canEditLeadInfo', () => {
    it('super_admin and marketing can edit any lead', () => {
      expect(canEditLeadInfo(superAdmin, leadCs2Unassigned)).toBe(true);
      expect(canEditLeadInfo(marketing, leadCs2Unassigned)).toBe(true);
    });
    it('admin can edit only own branch leads', () => {
      expect(canEditLeadInfo(adminCs1, leadCs1OwnedBySale1A)).toBe(true);
      expect(canEditLeadInfo(adminCs1, leadCs2Unassigned)).toBe(false);
      expect(canEditLeadInfo(adminCs2, leadCs1OwnedBySale1A)).toBe(false);
    });
    it('sale cannot edit lead info', () => {
      expect(canEditLeadInfo(saleCs1A, leadCs1OwnedBySale1A)).toBe(false);
    });
  });

  describe('canChangeStatus', () => {
    it('sale can change status only on own leads', () => {
      expect(canChangeStatus(saleCs1A, leadCs1OwnedBySale1A)).toBe(true);
      expect(canChangeStatus(saleCs1B, leadCs1OwnedBySale1A)).toBe(false);
    });
    it('admin can change status within own branch', () => {
      expect(canChangeStatus(adminCs1, leadCs1OwnedBySale1A)).toBe(true);
      expect(canChangeStatus(adminCs1, leadCs2Unassigned)).toBe(false);
    });
    it('marketing cannot change status', () => {
      expect(canChangeStatus(marketing, leadCs1OwnedBySale1A)).toBe(false);
    });
  });

  describe('canClosePurchase', () => {
    it('only sale (own) or admin (own branch) or super_admin', () => {
      expect(canClosePurchase(saleCs1A, leadCs1OwnedBySale1A)).toBe(true);
      expect(canClosePurchase(adminCs1, leadCs1OwnedBySale1A)).toBe(true);
      expect(canClosePurchase(marketing, leadCs1OwnedBySale1A)).toBe(false);
      expect(canClosePurchase(saleCs1B, leadCs1OwnedBySale1A)).toBe(false);
    });
  });

  describe('canAssign', () => {
    it('marketing, super_admin, and admin (own branch) can assign', () => {
      expect(canAssign(marketing, leadCs1OwnedBySale1A)).toBe(true);
      expect(canAssign(superAdmin, leadCs1OwnedBySale1A)).toBe(true);
      expect(canAssign(adminCs1, leadCs1OwnedBySale1A)).toBe(true);
      expect(canAssign(adminCs2, leadCs1OwnedBySale1A)).toBe(false);
      expect(canAssign(saleCs1A, leadCs1OwnedBySale1A)).toBe(false);
    });
  });
});
```

- [ ] **Step 2: Run — should fail (module missing)**

Run: `pnpm --filter @crm/api test -- leads.access.test.ts`

### Task 6.2: Implement leads/access.ts

**Files:**
- Create: `apps/api/src/modules/leads/access.ts`

- [ ] **Step 1:**

```ts
import { ForbiddenError } from '../../lib/errors.js';

type Role = 'super_admin' | 'admin' | 'marketing' | 'sale';

export interface Actor {
  id: string;
  role: Role;
  branchId: string | null;
}

export interface LeadForAccess {
  branchId: string | null;
  assignedSaleId: string | null;
}

export function canViewLead(actor: Actor, lead: LeadForAccess): boolean {
  if (actor.role === 'super_admin' || actor.role === 'marketing' || actor.role === 'admin') return true;
  // sale: only own leads
  return actor.id === lead.assignedSaleId;
}

export function canEditLeadInfo(actor: Actor, lead: LeadForAccess): boolean {
  if (actor.role === 'super_admin' || actor.role === 'marketing') return true;
  if (actor.role === 'admin') return actor.branchId === lead.branchId;
  return false; // sale cannot edit info
}

export function canChangeStatus(actor: Actor, lead: LeadForAccess): boolean {
  if (actor.role === 'super_admin') return true;
  if (actor.role === 'admin') return actor.branchId === lead.branchId;
  if (actor.role === 'sale') return actor.id === lead.assignedSaleId;
  return false; // marketing cannot change status
}

export function canClosePurchase(actor: Actor, lead: LeadForAccess): boolean {
  // Same rule as change status per spec
  return canChangeStatus(actor, lead);
}

export function canAssign(actor: Actor, lead: LeadForAccess): boolean {
  if (actor.role === 'super_admin' || actor.role === 'marketing') return true;
  if (actor.role === 'admin') return actor.branchId === lead.branchId;
  return false;
}

export function assertCanViewLead(actor: Actor, lead: LeadForAccess): void {
  if (!canViewLead(actor, lead)) throw new ForbiddenError('Cannot view this lead');
}
export function assertCanEditLeadInfo(actor: Actor, lead: LeadForAccess): void {
  if (!canEditLeadInfo(actor, lead)) throw new ForbiddenError('Cannot edit this lead');
}
export function assertCanChangeStatus(actor: Actor, lead: LeadForAccess): void {
  if (!canChangeStatus(actor, lead)) throw new ForbiddenError('Cannot change status');
}
export function assertCanClosePurchase(actor: Actor, lead: LeadForAccess): void {
  if (!canClosePurchase(actor, lead)) throw new ForbiddenError('Cannot close purchase');
}
export function assertCanAssign(actor: Actor, lead: LeadForAccess): void {
  if (!canAssign(actor, lead)) throw new ForbiddenError('Cannot assign this lead');
}
```

- [ ] **Step 2: Run tests — should all pass**

Run: `pnpm --filter @crm/api test -- leads.access.test.ts`

Expected: all pass.

### Task 6.3: Leads events stub

**Files:**
- Create: `apps/api/src/modules/leads/events.ts`

- [ ] **Step 1:**

```ts
/**
 * Stub event emitters. Sub-plan 2 will wire these to notification_log inserts.
 * For sub-plan 1 they are no-ops but retain the call sites so we don't have to
 * touch service code later.
 */

import type { AppDb } from '../../lib/db.js';
import type { LeadRow } from '@crm/db';

export interface LeadEventContext {
  db: AppDb;
  actorId: string;
}

export async function emitLeadAssigned(
  _ctx: LeadEventContext,
  _lead: LeadRow,
  _assignedToUserId: string,
): Promise<void> {
  // TODO(sub-plan 2): insert notification_log { type: 'lead_assigned' }
}

export async function emitLeadPurchased(_ctx: LeadEventContext, _lead: LeadRow): Promise<void> {
  // TODO(sub-plan 2): insert purchase celebration notifications
}

export async function emitLeadMerged(
  _ctx: LeadEventContext,
  _primaryLead: LeadRow,
  _mergedLeadIds: string[],
): Promise<void> {
  // TODO(sub-plan 2): optional notification
}
```

### Task 6.4: Leads repo — read operations

**Files:**
- Create: `apps/api/src/modules/leads/repo.ts`

- [ ] **Step 1: Part 1 — queries**

```ts
import {
  and,
  eq,
  or,
  like,
  gte,
  lte,
  desc,
  asc,
  inArray,
  sql,
  SQL,
} from 'drizzle-orm';
import {
  leads,
  customers,
  leadActivities,
  leadVehicleInterests,
  leadPurchases,
  users,
  type LeadRow,
  type LeadInsert,
} from '@crm/db';
import type { AppDb } from '../../lib/db.js';

export interface ListLeadsFilters {
  status?: string;
  priority?: string;
  branchId?: string;
  saleId?: string;
  sourceId?: string;
  q?: string;
  dateFrom?: number;
  dateTo?: number;
  sort: 'newest' | 'oldest' | 'stale';
  page: number;
  pageSize: number;
  /** Set by repo caller per role: sale → only own leads */
  forceSaleId?: string;
}

export function createLeadsRepo(db: AppDb) {
  return {
    async getById(id: string): Promise<LeadRow | undefined> {
      return db.query.leads.findFirst({ where: eq(leads.id, id) });
    },

    async getLeadDetail(id: string) {
      const lead = await db.query.leads.findFirst({ where: eq(leads.id, id) });
      if (!lead) return undefined;
      const customer = await db.query.customers.findFirst({
        where: eq(customers.id, lead.customerId),
      });
      const interestRows = await db
        .select({ vehicleModelId: leadVehicleInterests.vehicleModelId })
        .from(leadVehicleInterests)
        .where(eq(leadVehicleInterests.leadId, id));
      const purchase = await db.query.leadPurchases.findFirst({
        where: eq(leadPurchases.leadId, id),
      });
      return {
        lead,
        customer,
        vehicleModelIds: interestRows.map((r) => r.vehicleModelId),
        purchase,
      };
    },

    async listActivities(leadId: string) {
      return db
        .select({
          id: leadActivities.id,
          userId: leadActivities.userId,
          userDisplayName: users.displayName,
          type: leadActivities.type,
          fromValue: leadActivities.fromValue,
          toValue: leadActivities.toValue,
          content: leadActivities.content,
          createdAt: leadActivities.createdAt,
        })
        .from(leadActivities)
        .leftJoin(users, eq(leadActivities.userId, users.id))
        .where(eq(leadActivities.leadId, leadId))
        .orderBy(desc(leadActivities.createdAt));
    },

    async list(filters: ListLeadsFilters) {
      const clauses: SQL[] = [];
      if (filters.status) clauses.push(eq(leads.status, filters.status));
      if (filters.priority) clauses.push(eq(leads.priority, filters.priority));
      if (filters.branchId) clauses.push(eq(leads.branchId, filters.branchId));
      if (filters.sourceId) clauses.push(eq(leads.sourceId, filters.sourceId));
      if (filters.dateFrom) clauses.push(gte(leads.receivedAt, filters.dateFrom));
      if (filters.dateTo) clauses.push(lte(leads.receivedAt, filters.dateTo));
      if (filters.forceSaleId) {
        clauses.push(eq(leads.assignedSaleId, filters.forceSaleId));
      } else if (filters.saleId) {
        clauses.push(eq(leads.assignedSaleId, filters.saleId));
      }
      // text search on customer phone + fullName via join
      const base = db
        .select({
          lead: leads,
          customer: customers,
        })
        .from(leads)
        .innerJoin(customers, eq(leads.customerId, customers.id));

      let query = base;
      if (filters.q) {
        const term = `%${filters.q}%`;
        clauses.push(or(like(customers.phone, term), like(customers.fullName, term))!);
      }
      if (clauses.length) query = query.where(and(...clauses)) as typeof query;

      const orderCol =
        filters.sort === 'oldest'
          ? asc(leads.receivedAt)
          : filters.sort === 'stale'
            ? asc(leads.lastStatusAt)
            : desc(leads.receivedAt);

      const offset = (filters.page - 1) * filters.pageSize;
      const rows = await query.orderBy(orderCol).limit(filters.pageSize).offset(offset);

      // Count (separate query, same filters)
      const countQuery = db
        .select({ c: sql<number>`COUNT(*)` })
        .from(leads)
        .innerJoin(customers, eq(leads.customerId, customers.id));
      const total = clauses.length
        ? ((await countQuery.where(and(...clauses)))[0]?.c ?? 0)
        : ((await countQuery)[0]?.c ?? 0);

      return { rows, total: Number(total) };
    },

    // ...write operations continue in next task
  };
}

export type LeadsRepo = ReturnType<typeof createLeadsRepo>;
```

### Task 6.5: Leads repo — write operations

**Files:**
- Modify: `apps/api/src/modules/leads/repo.ts` — append to the returned object (before closing `}`) by keeping the file logically cohesive. For clarity, replace the `// ...write operations continue in next task` comment with the write methods below.

- [ ] **Step 1: Replace the placeholder comment with:**

```ts
    async insertLead(row: LeadInsert): Promise<LeadRow> {
      await db.insert(leads).values(row);
      const created = await db.query.leads.findFirst({ where: eq(leads.id, row.id) });
      if (!created) throw new Error('Lead insert failed');
      return created;
    },

    async insertVehicleInterests(leadId: string, vehicleModelIds: string[]): Promise<void> {
      if (vehicleModelIds.length === 0) return;
      await db.insert(leadVehicleInterests).values(
        vehicleModelIds.map((id) => ({ leadId, vehicleModelId: id })),
      );
    },

    async replaceVehicleInterests(leadId: string, vehicleModelIds: string[]): Promise<void> {
      await db.delete(leadVehicleInterests).where(eq(leadVehicleInterests.leadId, leadId));
      await this.insertVehicleInterests(leadId, vehicleModelIds);
    },

    async updateLead(id: string, patch: Partial<LeadInsert>): Promise<void> {
      await db.update(leads).set({ ...patch, updatedAt: Date.now() }).where(eq(leads.id, id));
    },

    async insertActivity(row: {
      id: string;
      leadId: string;
      userId: string;
      type: string;
      fromValue?: string | null;
      toValue?: string | null;
      content?: string | null;
    }): Promise<void> {
      await db.insert(leadActivities).values({
        id: row.id,
        leadId: row.leadId,
        userId: row.userId,
        type: row.type,
        fromValue: row.fromValue ?? null,
        toValue: row.toValue ?? null,
        content: row.content ?? null,
        createdAt: Date.now(),
      });
    },

    async insertPurchase(row: {
      leadId: string;
      vehicleModelId: string;
      color: string | null;
      salePrice: number;
      paymentMethod: string;
      invoiceNumber: string | null;
      purchasedAt: number;
      createdBy: string;
    }): Promise<void> {
      await db.insert(leadPurchases).values({
        leadId: row.leadId,
        vehicleModelId: row.vehicleModelId,
        color: row.color,
        salePrice: row.salePrice,
        paymentMethod: row.paymentMethod,
        invoiceNumber: row.invoiceNumber,
        purchasedAt: row.purchasedAt,
        createdBy: row.createdBy,
        createdAt: Date.now(),
      });
    },
```

### Task 6.6: Leads service — createLead (most complex)

**Files:**
- Create: `apps/api/src/modules/leads/service.ts`

- [ ] **Step 1: Top of file, shared deps + createLead**

```ts
import { newId } from '@crm/shared/utils/ulid';
import { BadRequestError, NotFoundError, ConflictError } from '../../lib/errors.js';
import type { LeadsRepo } from './repo.js';
import type { CustomersRepo } from '../customers/repo.js';
import type { UsersRepo } from '../users/repo.js';
import type { AppDb } from '../../lib/db.js';
import type { LeadRow } from '@crm/db';
import {
  assertCanViewLead,
  assertCanEditLeadInfo,
  assertCanChangeStatus,
  assertCanClosePurchase,
  assertCanAssign,
  type Actor,
} from './access.js';
import { emitLeadAssigned, emitLeadPurchased, type LeadEventContext } from './events.js';
import type {
  CreateLeadInput,
  ChangeStatusInputSchema,
  ClosePurchaseInput,
} from '@crm/shared/schemas';

export interface LeadsServiceDeps {
  db: AppDb;
  leadsRepo: LeadsRepo;
  customersRepo: CustomersRepo;
  usersRepo: UsersRepo;
}

export interface CreateLeadResult {
  lead: LeadRow;
  duplicateWarning: null | {
    customerId: string;
    previousLeads: Array<{
      id: string;
      status: string;
      assignedSaleId: string | null;
      createdAt: number;
    }>;
  };
}

export async function createLeadService(
  deps: LeadsServiceDeps,
  actor: Actor,
  input: CreateLeadInput,
): Promise<CreateLeadResult> {
  if (!['super_admin', 'admin', 'marketing'].includes(actor.role)) {
    throw new BadRequestError('Not allowed to create leads');
  }

  const now = Date.now();

  // Validate assigned sale if provided
  let branchId: string | null = input.branchId ?? null;
  if (input.assignToSaleId) {
    const sale = await deps.usersRepo.getById(input.assignToSaleId);
    if (!sale || sale.role !== 'sale' || !sale.active) {
      throw new BadRequestError('Invalid assignee (must be an active sale)');
    }
    branchId = branchId ?? sale.branchId;
    if (actor.role === 'admin' && actor.branchId !== sale.branchId) {
      throw new BadRequestError('Admin cannot assign leads to sales outside own branch');
    }
  }

  // Upsert customer
  const customerId = input.mergeIntoCustomerId ?? newId();
  const { customer, isNew } = await deps.customersRepo.upsertByPhone(
    input.phone,
    {
      fullName: input.fullName,
      area: input.area ?? null,
      notes: null,
      firstSeenAt: now,
      lastSeenAt: now,
      totalLeads: 0,
      hasPurchased: false,
      createdAt: now,
      updatedAt: now,
    },
    customerId,
  );

  // Build duplicateWarning BEFORE inserting the new lead
  let duplicateWarning: CreateLeadResult['duplicateWarning'] = null;
  if (!isNew && !input.mergeIntoCustomerId) {
    // Caller did not pre-acknowledge the duplicate — return warning and STILL create the lead
    // attached to the existing customer. Client may want to handle this as confirmed via re-submit.
    const prior = await deps.customersRepo.listLeadsForCustomer(customer.id);
    duplicateWarning = {
      customerId: customer.id,
      previousLeads: prior.map((l) => ({
        id: l.id,
        status: l.status,
        assignedSaleId: l.assignedSaleId,
        createdAt: l.createdAt,
      })),
    };
  }

  // Insert lead — ALWAYS uncontacted, per spec 3.3 and 5.1
  const leadId = newId();
  const lead = await deps.leadsRepo.insertLead({
    id: leadId,
    customerId: customer.id,
    branchId,
    assignedSaleId: input.assignToSaleId ?? null,
    sourceId: input.sourceId,
    status: 'uncontacted',
    priority: input.priority,
    receivedAt: now,
    assignedAt: input.assignToSaleId ? now : null,
    acceptedAt: null,
    lastStatusAt: now,
    saleNote: null,
    adminNote: input.adminNote ?? null,
    closedAt: null,
    createdBy: actor.id,
    createdAt: now,
    updatedAt: now,
  });

  await deps.customersRepo.incrementLeadCount(customer.id);

  if (input.vehicleModelIds && input.vehicleModelIds.length > 0) {
    await deps.leadsRepo.insertVehicleInterests(leadId, input.vehicleModelIds);
  }

  // Activities
  await deps.leadsRepo.insertActivity({
    id: newId(),
    leadId,
    userId: actor.id,
    type: 'created',
  });

  if (input.assignToSaleId) {
    await deps.leadsRepo.insertActivity({
      id: newId(),
      leadId,
      userId: actor.id,
      type: 'assigned',
      toValue: JSON.stringify({ saleId: input.assignToSaleId }),
    });
    const ctx: LeadEventContext = { db: deps.db, actorId: actor.id };
    await emitLeadAssigned(ctx, lead, input.assignToSaleId);
  }

  return { lead, duplicateWarning };
}
```

### Task 6.7: Leads service — assign, accept, status, note, priority

**Files:**
- Modify: `apps/api/src/modules/leads/service.ts` (append)

- [ ] **Step 1: Append**

```ts
export async function assignLeadService(
  deps: LeadsServiceDeps,
  actor: Actor,
  leadId: string,
  saleId: string,
) {
  const lead = await deps.leadsRepo.getById(leadId);
  if (!lead) throw new NotFoundError('Lead not found');
  assertCanAssign(actor, lead);

  const sale = await deps.usersRepo.getById(saleId);
  if (!sale || sale.role !== 'sale' || !sale.active) {
    throw new BadRequestError('Invalid sale');
  }
  if (actor.role === 'admin' && actor.branchId !== sale.branchId) {
    throw new BadRequestError('Cannot assign to sale outside own branch');
  }

  const previousSaleId = lead.assignedSaleId;
  const now = Date.now();
  await deps.leadsRepo.updateLead(leadId, {
    assignedSaleId: saleId,
    branchId: sale.branchId,
    assignedAt: lead.assignedAt ?? now,
    // do NOT change status here — spec 5.1: lead stays uncontacted until /accept
  });

  await deps.leadsRepo.insertActivity({
    id: newId(),
    leadId,
    userId: actor.id,
    type: previousSaleId ? 'reassigned' : 'assigned',
    fromValue: previousSaleId ? JSON.stringify({ saleId: previousSaleId }) : null,
    toValue: JSON.stringify({ saleId }),
  });

  const updated = await deps.leadsRepo.getById(leadId);
  const ctx: LeadEventContext = { db: deps.db, actorId: actor.id };
  if (updated) await emitLeadAssigned(ctx, updated, saleId);
}

export async function acceptLeadService(deps: LeadsServiceDeps, actor: Actor, leadId: string) {
  const lead = await deps.leadsRepo.getById(leadId);
  if (!lead) throw new NotFoundError('Lead not found');
  // Only the assigned sale (or a superadmin/admin of same branch) can accept
  if (actor.role === 'sale' && actor.id !== lead.assignedSaleId) {
    throw new BadRequestError('Only the assigned sale can accept this lead');
  }
  if (actor.role === 'marketing') {
    throw new BadRequestError('Marketing cannot accept leads');
  }
  if (lead.status !== 'uncontacted') {
    throw new BadRequestError(`Lead is already in status '${lead.status}' — cannot accept`);
  }

  const now = Date.now();
  await deps.leadsRepo.updateLead(leadId, {
    status: 'new',
    acceptedAt: now,
    lastStatusAt: now,
  });

  await deps.leadsRepo.insertActivity({
    id: newId(),
    leadId,
    userId: actor.id,
    type: 'accepted',
    fromValue: JSON.stringify({ status: 'uncontacted' }),
    toValue: JSON.stringify({ status: 'new' }),
  });
}

export async function changeStatusService(
  deps: LeadsServiceDeps,
  actor: Actor,
  leadId: string,
  newStatus: string,
  note: string | null,
) {
  const lead = await deps.leadsRepo.getById(leadId);
  if (!lead) throw new NotFoundError('Lead not found');
  assertCanChangeStatus(actor, lead);

  if (lead.status === newStatus) {
    throw new BadRequestError('Lead is already in that status');
  }
  if (lead.status === 'purchased' || lead.status === 'lost') {
    throw new BadRequestError('Cannot change status of a closed lead');
  }
  if (newStatus === 'purchased') {
    throw new BadRequestError('Use /close-purchase to mark as purchased');
  }
  if (newStatus === 'uncontacted') {
    throw new BadRequestError('Cannot revert to uncontacted');
  }

  const now = Date.now();
  await deps.leadsRepo.updateLead(leadId, {
    status: newStatus,
    lastStatusAt: now,
    saleNote: note ?? lead.saleNote,
    closedAt: newStatus === 'lost' ? now : lead.closedAt,
  });

  await deps.leadsRepo.insertActivity({
    id: newId(),
    leadId,
    userId: actor.id,
    type: 'status_changed',
    fromValue: JSON.stringify({ status: lead.status }),
    toValue: JSON.stringify({ status: newStatus }),
    content: note ?? null,
  });
}

export async function addNoteService(
  deps: LeadsServiceDeps,
  actor: Actor,
  leadId: string,
  content: string,
  type: 'sale' | 'admin',
) {
  const lead = await deps.leadsRepo.getById(leadId);
  if (!lead) throw new NotFoundError('Lead not found');

  if (type === 'sale') {
    assertCanChangeStatus(actor, lead); // same rule as status change
    await deps.leadsRepo.updateLead(leadId, {
      saleNote: content,
      lastStatusAt: Date.now(), // note refreshes stale timer
    });
    await deps.leadsRepo.insertActivity({
      id: newId(),
      leadId,
      userId: actor.id,
      type: 'sale_note_added',
      content,
    });
  } else {
    // admin note — canEditLeadInfo applies
    assertCanEditLeadInfo(actor, lead);
    await deps.leadsRepo.updateLead(leadId, { adminNote: content });
    await deps.leadsRepo.insertActivity({
      id: newId(),
      leadId,
      userId: actor.id,
      type: 'admin_note_added',
      content,
    });
  }
}

export async function changePriorityService(
  deps: LeadsServiceDeps,
  actor: Actor,
  leadId: string,
  newPriority: 'hot' | 'warm' | 'cold',
) {
  const lead = await deps.leadsRepo.getById(leadId);
  if (!lead) throw new NotFoundError('Lead not found');
  assertCanEditLeadInfo(actor, lead);

  if (lead.priority === newPriority) return;
  await deps.leadsRepo.updateLead(leadId, { priority: newPriority });
  await deps.leadsRepo.insertActivity({
    id: newId(),
    leadId,
    userId: actor.id,
    type: 'priority_changed',
    fromValue: JSON.stringify({ priority: lead.priority }),
    toValue: JSON.stringify({ priority: newPriority }),
  });
}

export async function updateLeadInfoService(
  deps: LeadsServiceDeps,
  actor: Actor,
  leadId: string,
  patch: {
    fullName?: string;
    area?: string | null;
    sourceId?: string;
    vehicleModelIds?: string[];
    priority?: 'hot' | 'warm' | 'cold';
    adminNote?: string | null;
  },
) {
  const lead = await deps.leadsRepo.getById(leadId);
  if (!lead) throw new NotFoundError('Lead not found');
  assertCanEditLeadInfo(actor, lead);

  // fullName/area are actually on customer, patch there
  if (patch.fullName !== undefined || patch.area !== undefined) {
    const customer = await deps.customersRepo.getById(lead.customerId);
    if (customer) {
      // direct update via drizzle since customers repo doesn't expose generic update
      // (Add a method in customers repo if needed — inlined here for brevity)
    }
  }

  const leadPatch: Partial<Parameters<typeof deps.leadsRepo.updateLead>[1]> = {};
  if (patch.sourceId !== undefined) leadPatch.sourceId = patch.sourceId;
  if (patch.priority !== undefined) leadPatch.priority = patch.priority;
  if (patch.adminNote !== undefined) leadPatch.adminNote = patch.adminNote;

  if (Object.keys(leadPatch).length > 0) {
    await deps.leadsRepo.updateLead(leadId, leadPatch);
  }

  if (patch.vehicleModelIds) {
    await deps.leadsRepo.replaceVehicleInterests(leadId, patch.vehicleModelIds);
  }
}
```

**Note for implementer:** The `updateLeadInfoService` above leaves customer-side fields (`fullName`, `area`) as a TODO inline. Add a generic `updateCustomer` method to `customers/repo.ts` (takes `(id, patch)`) and call it here. Keep this task small by adding that helper method and calling it.

### Task 6.7b: Extend customers repo with updateCustomer + useit in leads service

**Files:**
- Modify: `apps/api/src/modules/customers/repo.ts`
- Modify: `apps/api/src/modules/leads/service.ts`

- [ ] **Step 1: Add to customers repo**

```ts
    async updateCustomer(id: string, patch: Partial<CustomerInsert>): Promise<void> {
      await db.update(customers).set({ ...patch, updatedAt: Date.now() }).where(eq(customers.id, id));
    },
```

- [ ] **Step 2: Replace the TODO block in leads service.ts updateLeadInfoService with:**

```ts
  if (patch.fullName !== undefined || patch.area !== undefined) {
    await deps.customersRepo.updateCustomer(lead.customerId, {
      fullName: patch.fullName,
      area: patch.area,
    });
  }
```

### Task 6.8: Leads service — closePurchase (transaction)

**Files:**
- Modify: `apps/api/src/modules/leads/service.ts` (append)

- [ ] **Step 1:**

```ts
export async function closePurchaseService(
  deps: LeadsServiceDeps,
  actor: Actor,
  leadId: string,
  input: ClosePurchaseInput,
) {
  const lead = await deps.leadsRepo.getById(leadId);
  if (!lead) throw new NotFoundError('Lead not found');
  assertCanClosePurchase(actor, lead);

  if (lead.status === 'purchased') {
    throw new ConflictError('Lead already purchased');
  }
  if (lead.status === 'lost') {
    throw new BadRequestError('Cannot purchase a lost lead');
  }

  const now = Date.now();
  const purchasedAt = input.purchasedAt ?? now;

  // D1 does not support multi-statement transactions via drizzle yet.
  // We execute sequentially; any failure between steps leaves partial state.
  // Mitigation: check lead.status again at start to catch most races;
  // and if insertPurchase fails due to PK conflict, caller gets 409 and can retry.
  //
  // For a stricter guarantee later, wrap with `db.batch(...)` (D1's batch API).

  await deps.leadsRepo.insertPurchase({
    leadId: lead.id,
    vehicleModelId: input.vehicleModelId,
    color: input.color ?? null,
    salePrice: input.salePrice,
    paymentMethod: input.paymentMethod,
    invoiceNumber: input.invoiceNumber ?? null,
    purchasedAt,
    createdBy: actor.id,
  });

  await deps.leadsRepo.updateLead(lead.id, {
    status: 'purchased',
    lastStatusAt: now,
    closedAt: now,
  });

  await deps.customersRepo.markPurchased(lead.customerId);

  await deps.leadsRepo.insertActivity({
    id: newId(),
    leadId: lead.id,
    userId: actor.id,
    type: 'status_changed',
    fromValue: JSON.stringify({ status: lead.status }),
    toValue: JSON.stringify({ status: 'purchased' }),
    content: JSON.stringify({
      vehicleModelId: input.vehicleModelId,
      salePrice: input.salePrice,
      paymentMethod: input.paymentMethod,
    }),
  });

  const updated = await deps.leadsRepo.getById(lead.id);
  const ctx: LeadEventContext = { db: deps.db, actorId: actor.id };
  if (updated) await emitLeadPurchased(ctx, updated);

  return updated!;
}
```

### Task 6.9: Leads service — list, get detail

**Files:**
- Modify: `apps/api/src/modules/leads/service.ts` (append)

- [ ] **Step 1:**

```ts
import type { ListLeadsQuery } from '@crm/shared/schemas';

export async function listLeadsService(deps: LeadsServiceDeps, actor: Actor, query: ListLeadsQuery) {
  const forceSaleId = actor.role === 'sale' ? actor.id : undefined;
  const filters: Parameters<LeadsRepo['list']>[0] = {
    status: query.status,
    priority: query.priority,
    branchId: query.branchId,
    saleId: query.saleId,
    sourceId: query.sourceId,
    q: query.q,
    dateFrom: query.dateFrom,
    dateTo: query.dateTo,
    sort: query.sort,
    page: query.page,
    pageSize: query.pageSize,
    forceSaleId,
  };
  return deps.leadsRepo.list(filters);
}

export async function getLeadDetailService(
  deps: LeadsServiceDeps,
  actor: Actor,
  leadId: string,
) {
  const detail = await deps.leadsRepo.getLeadDetail(leadId);
  if (!detail) throw new NotFoundError('Lead not found');
  assertCanViewLead(actor, detail.lead);
  const activities = await deps.leadsRepo.listActivities(leadId);
  return { ...detail, activities };
}
```

### Task 6.10: Leads routes

**Files:**
- Create: `apps/api/src/modules/leads/routes.ts`

- [ ] **Step 1:**

```ts
import { Hono } from 'hono';
import {
  createLeadInputSchema,
  updateLeadInfoInputSchema,
  assignLeadInputSchema,
  changeStatusInputSchema,
  changePriorityInputSchema,
  addNoteInputSchema,
  listLeadsQuerySchema,
  closePurchaseInputSchema,
} from '@crm/shared/schemas';
import type { CloudflareBindings, RequestContext } from '../../env.js';
import { requireAuth, getUser } from '../../middleware/requireAuth.js';
import { createDb } from '../../lib/db.js';
import { createLeadsRepo } from './repo.js';
import { createCustomersRepo } from '../customers/repo.js';
import { createUsersRepo } from '../users/repo.js';
import {
  createLeadService,
  assignLeadService,
  acceptLeadService,
  changeStatusService,
  addNoteService,
  changePriorityService,
  updateLeadInfoService,
  closePurchaseService,
  listLeadsService,
  getLeadDetailService,
} from './service.js';

export const leadsRoutes = new Hono<{
  Bindings: CloudflareBindings;
  Variables: RequestContext;
}>();

leadsRoutes.use('*', requireAuth);

function deps(c: any) {
  const db = createDb(c.env.DB);
  return {
    db,
    leadsRepo: createLeadsRepo(db),
    customersRepo: createCustomersRepo(db),
    usersRepo: createUsersRepo(db),
  };
}

leadsRoutes.get('/', async (c) => {
  const actor = getUser(c);
  const query = listLeadsQuerySchema.parse(Object.fromEntries(new URL(c.req.url).searchParams));
  const { rows, total } = await listLeadsService(deps(c), actor, query);
  return c.json({ leads: rows, pagination: { page: query.page, pageSize: query.pageSize, total } });
});

leadsRoutes.post('/', async (c) => {
  const actor = getUser(c);
  const input = createLeadInputSchema.parse(await c.req.json());
  const result = await createLeadService(deps(c), actor, input);
  return c.json(result, 201);
});

leadsRoutes.get('/:id', async (c) => {
  const actor = getUser(c);
  const detail = await getLeadDetailService(deps(c), actor, c.req.param('id'));
  return c.json(detail);
});

leadsRoutes.patch('/:id', async (c) => {
  const actor = getUser(c);
  const input = updateLeadInfoInputSchema.parse(await c.req.json());
  await updateLeadInfoService(deps(c), actor, c.req.param('id'), input);
  return c.json({ ok: true });
});

leadsRoutes.post('/:id/assign', async (c) => {
  const actor = getUser(c);
  const { saleId } = assignLeadInputSchema.parse(await c.req.json());
  await assignLeadService(deps(c), actor, c.req.param('id'), saleId);
  return c.json({ ok: true });
});

leadsRoutes.post('/:id/accept', async (c) => {
  const actor = getUser(c);
  await acceptLeadService(deps(c), actor, c.req.param('id'));
  return c.json({ ok: true });
});

leadsRoutes.post('/:id/status', async (c) => {
  const actor = getUser(c);
  const { status, note } = changeStatusInputSchema.parse(await c.req.json());
  await changeStatusService(deps(c), actor, c.req.param('id'), status, note ?? null);
  return c.json({ ok: true });
});

leadsRoutes.post('/:id/priority', async (c) => {
  const actor = getUser(c);
  const { priority } = changePriorityInputSchema.parse(await c.req.json());
  await changePriorityService(deps(c), actor, c.req.param('id'), priority);
  return c.json({ ok: true });
});

leadsRoutes.post('/:id/note', async (c) => {
  const actor = getUser(c);
  const { content, type } = addNoteInputSchema.parse(await c.req.json());
  await addNoteService(deps(c), actor, c.req.param('id'), content, type);
  return c.json({ ok: true });
});

leadsRoutes.post('/:id/close-purchase', async (c) => {
  const actor = getUser(c);
  const input = closePurchaseInputSchema.parse(await c.req.json());
  const lead = await closePurchaseService(deps(c), actor, c.req.param('id'), input);
  return c.json({ lead });
});

leadsRoutes.get('/:id/activities', async (c) => {
  const actor = getUser(c);
  const detail = await getLeadDetailService(deps(c), actor, c.req.param('id'));
  return c.json({ activities: detail.activities });
});
```

- [ ] **Step 2: Mount in app.ts**

```ts
import { leadsRoutes } from './modules/leads/routes.js';
app.route('/api/v1/leads', leadsRoutes);
```

### Task 6.11: Leads integration test — create lead (happy path + duplicate warning)

**Files:**
- Create: `apps/api/src/__tests__/integration/leads.test.ts`

- [ ] **Step 1:**

```ts
import { describe, it, expect } from 'vitest';
import { setupTestApp, authedFetch } from '../helpers/testApp.js';

describe('POST /api/v1/leads', () => {
  it('marketing creates a new lead with a brand-new phone', async () => {
    const { app, env, seeds } = await setupTestApp();
    const res = await authedFetch(app, env, seeds.marketing.id, '/api/v1/leads', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        phone: '0912345678',
        fullName: 'Nguyễn Văn A',
        area: 'Phúc Yên',
        sourceId: 'fb_ads',
        vehicleModelIds: ['feliz-2025'],
        priority: 'hot',
        assignToSaleId: seeds.saleCs1A.id,
      }),
    });
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.lead.status).toBe('uncontacted'); // ALWAYS uncontacted at creation
    expect(body.lead.assignedSaleId).toBe(seeds.saleCs1A.id);
    expect(body.lead.branchId).toBe('cs1'); // derived from assignee
    expect(body.duplicateWarning).toBeNull();
  });

  it('returns duplicateWarning when phone already exists', async () => {
    const { app, env, seeds } = await setupTestApp();
    const res = await authedFetch(app, env, seeds.marketing.id, '/api/v1/leads', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        phone: '0985880986', // seeded existing customer
        fullName: 'Nguyễn Huy Cường',
        sourceId: 'fb_ads',
      }),
    });
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.duplicateWarning).not.toBeNull();
    expect(body.duplicateWarning.previousLeads.length).toBe(1);
  });

  it('sale cannot create leads', async () => {
    const { app, env, seeds } = await setupTestApp();
    const res = await authedFetch(app, env, seeds.saleCs1A.id, '/api/v1/leads', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        phone: '0900000000',
        fullName: 'X',
        sourceId: 'fb_ads',
      }),
    });
    expect(res.status).toBe(400);
  });

  it('rejects assignment to a non-sale user', async () => {
    const { app, env, seeds } = await setupTestApp();
    const res = await authedFetch(app, env, seeds.marketing.id, '/api/v1/leads', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        phone: '0911111111',
        fullName: 'Y',
        sourceId: 'fb_ads',
        assignToSaleId: seeds.marketing.id,
      }),
    });
    expect(res.status).toBe(400);
  });

  it('normalizes phone so 0985..., 84985..., +84985... all match', async () => {
    const { app, env, seeds } = await setupTestApp();
    const body1 = await (
      await authedFetch(app, env, seeds.marketing.id, '/api/v1/leads', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          phone: '0922333444',
          fullName: 'A',
          sourceId: 'fb_ads',
        }),
      })
    ).json();
    // Second attempt with different format → should see duplicate warning
    const res2 = await authedFetch(app, env, seeds.marketing.id, '/api/v1/leads', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        phone: '+84922333444',
        fullName: 'A',
        sourceId: 'fb_ads',
      }),
    });
    const body2 = await res2.json();
    expect(body2.duplicateWarning).not.toBeNull();
    expect(body2.duplicateWarning.customerId).toBe(body1.lead.customerId);
  });
});
```

### Task 6.12: Leads integration test — accept flow (the status semantics fix)

**Files:**
- Modify: `apps/api/src/__tests__/integration/leads.test.ts` (append)

- [ ] **Step 1:**

```ts
describe('POST /api/v1/leads/:id/accept', () => {
  it('transitions uncontacted → new when assigned sale accepts', async () => {
    const { app, env, seeds } = await setupTestApp();
    const createRes = await authedFetch(app, env, seeds.marketing.id, '/api/v1/leads', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        phone: '0912000000',
        fullName: 'Accept Test',
        sourceId: 'fb_ads',
        assignToSaleId: seeds.saleCs1A.id,
      }),
    });
    const { lead } = await createRes.json();
    expect(lead.status).toBe('uncontacted');

    const acceptRes = await authedFetch(
      app,
      env,
      seeds.saleCs1A.id,
      `/api/v1/leads/${lead.id}/accept`,
      { method: 'POST' },
    );
    expect(acceptRes.status).toBe(200);

    const getRes = await authedFetch(app, env, seeds.saleCs1A.id, `/api/v1/leads/${lead.id}`);
    const detail = await getRes.json();
    expect(detail.lead.status).toBe('new');
    expect(detail.lead.acceptedAt).toBeGreaterThan(0);
    const types = detail.activities.map((a: any) => a.type);
    expect(types).toContain('accepted');
  });

  it('rejects accept from a sale other than the assignee', async () => {
    const { app, env, seeds } = await setupTestApp();
    const createRes = await authedFetch(app, env, seeds.marketing.id, '/api/v1/leads', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        phone: '0912000001',
        fullName: 'X',
        sourceId: 'fb_ads',
        assignToSaleId: seeds.saleCs1A.id,
      }),
    });
    const { lead } = await createRes.json();
    const res = await authedFetch(
      app,
      env,
      seeds.saleCs1B.id,
      `/api/v1/leads/${lead.id}/accept`,
      { method: 'POST' },
    );
    expect(res.status).toBe(400);
  });

  it('rejects accept when lead already in status new', async () => {
    const { app, env, seeds } = await setupTestApp();
    const createRes = await authedFetch(app, env, seeds.marketing.id, '/api/v1/leads', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        phone: '0912000002',
        fullName: 'X',
        sourceId: 'fb_ads',
        assignToSaleId: seeds.saleCs1A.id,
      }),
    });
    const { lead } = await createRes.json();
    // first accept OK
    await authedFetch(app, env, seeds.saleCs1A.id, `/api/v1/leads/${lead.id}/accept`, {
      method: 'POST',
    });
    // second should fail
    const res = await authedFetch(
      app,
      env,
      seeds.saleCs1A.id,
      `/api/v1/leads/${lead.id}/accept`,
      { method: 'POST' },
    );
    expect(res.status).toBe(400);
  });
});
```

### Task 6.13: Leads integration test — RBAC on list + status + info

**Files:**
- Modify: `apps/api/src/__tests__/integration/leads.test.ts` (append)

- [ ] **Step 1:**

```ts
describe('leads RBAC and listing', () => {
  it('sale list returns only own leads', async () => {
    const { app, env, seeds } = await setupTestApp();
    // Create 2 leads, one for linh, one for phuong
    await authedFetch(app, env, seeds.marketing.id, '/api/v1/leads', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        phone: '0931111111',
        fullName: 'For Linh',
        sourceId: 'fb_ads',
        assignToSaleId: seeds.saleCs1A.id,
      }),
    });
    await authedFetch(app, env, seeds.marketing.id, '/api/v1/leads', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        phone: '0932222222',
        fullName: 'For Phuong',
        sourceId: 'fb_ads',
        assignToSaleId: seeds.saleCs1B.id,
      }),
    });

    const res = await authedFetch(app, env, seeds.saleCs1A.id, '/api/v1/leads');
    const body = await res.json();
    // Seeded 1 + 1 new for linh = 2; phuong's lead must not appear
    for (const l of body.leads) {
      expect(l.lead.assignedSaleId).toBe(seeds.saleCs1A.id);
    }
  });

  it('admin cs1 can read a cs2 lead but cannot change its status', async () => {
    const { app, env, seeds } = await setupTestApp();
    const createRes = await authedFetch(app, env, seeds.marketing.id, '/api/v1/leads', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        phone: '0941111111',
        fullName: 'CS2 lead',
        sourceId: 'fb_ads',
        assignToSaleId: seeds.saleCs2A.id,
      }),
    });
    const { lead } = await createRes.json();

    const getRes = await authedFetch(app, env, seeds.adminCs1.id, `/api/v1/leads/${lead.id}`);
    expect(getRes.status).toBe(200);

    const statusRes = await authedFetch(
      app,
      env,
      seeds.adminCs1.id,
      `/api/v1/leads/${lead.id}/status`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ status: 'visited' }),
      },
    );
    expect(statusRes.status).toBe(403);
  });

  it('marketing cannot change status', async () => {
    const { app, env, seeds } = await setupTestApp();
    const createRes = await authedFetch(app, env, seeds.marketing.id, '/api/v1/leads', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        phone: '0951111111',
        fullName: 'X',
        sourceId: 'fb_ads',
        assignToSaleId: seeds.saleCs1A.id,
      }),
    });
    const { lead } = await createRes.json();
    // Sale must accept first
    await authedFetch(app, env, seeds.saleCs1A.id, `/api/v1/leads/${lead.id}/accept`, {
      method: 'POST',
    });
    // Marketing attempts status change → 403
    const res = await authedFetch(
      app,
      env,
      seeds.marketing.id,
      `/api/v1/leads/${lead.id}/status`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ status: 'considering' }),
      },
    );
    expect(res.status).toBe(403);
  });

  it('marketing can edit admin note', async () => {
    const { app, env, seeds } = await setupTestApp();
    const createRes = await authedFetch(app, env, seeds.marketing.id, '/api/v1/leads', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        phone: '0961111111',
        fullName: 'X',
        sourceId: 'fb_ads',
      }),
    });
    const { lead } = await createRes.json();
    const res = await authedFetch(app, env, seeds.marketing.id, `/api/v1/leads/${lead.id}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ adminNote: 'MKT lưu ý: KH khó' }),
    });
    expect(res.status).toBe(200);
  });
});
```

### Task 6.14: Leads integration test — close purchase

**Files:**
- Modify: `apps/api/src/__tests__/integration/leads.test.ts` (append)

- [ ] **Step 1:**

```ts
describe('POST /api/v1/leads/:id/close-purchase', () => {
  it('sale closes purchase — lead becomes purchased, customer marked, activity logged', async () => {
    const { app, env, seeds } = await setupTestApp();
    const createRes = await authedFetch(app, env, seeds.marketing.id, '/api/v1/leads', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        phone: '0971111111',
        fullName: 'Buyer',
        sourceId: 'fb_ads',
        assignToSaleId: seeds.saleCs1A.id,
      }),
    });
    const { lead } = await createRes.json();
    await authedFetch(app, env, seeds.saleCs1A.id, `/api/v1/leads/${lead.id}/accept`, {
      method: 'POST',
    });

    const closeRes = await authedFetch(
      app,
      env,
      seeds.saleCs1A.id,
      `/api/v1/leads/${lead.id}/close-purchase`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          vehicleModelId: 'feliz-2025',
          color: 'Xanh',
          salePrice: 32500000,
          paymentMethod: 'installment',
          invoiceNumber: 'HD-0001',
        }),
      },
    );
    expect(closeRes.status).toBe(200);
    const body = await closeRes.json();
    expect(body.lead.status).toBe('purchased');
    expect(body.lead.closedAt).toBeGreaterThan(0);

    // Customer should be marked
    const phoneRes = await authedFetch(
      app,
      env,
      seeds.marketing.id,
      '/api/v1/customers/by-phone?phone=0971111111',
    );
    const phoneBody = await phoneRes.json();
    expect(phoneBody.customer.hasPurchased).toBe(true);
  });

  it('rejects close-purchase by a different sale', async () => {
    const { app, env, seeds } = await setupTestApp();
    const createRes = await authedFetch(app, env, seeds.marketing.id, '/api/v1/leads', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        phone: '0981111111',
        fullName: 'X',
        sourceId: 'fb_ads',
        assignToSaleId: seeds.saleCs1A.id,
      }),
    });
    const { lead } = await createRes.json();
    const res = await authedFetch(
      app,
      env,
      seeds.saleCs1B.id,
      `/api/v1/leads/${lead.id}/close-purchase`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          vehicleModelId: 'feliz-2025',
          color: 'Đỏ',
          salePrice: 32500000,
          paymentMethod: 'cash',
        }),
      },
    );
    expect(res.status).toBe(403);
  });

  it('rejects closing an already-purchased lead', async () => {
    const { app, env, seeds } = await setupTestApp();
    const createRes = await authedFetch(app, env, seeds.marketing.id, '/api/v1/leads', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        phone: '0991111111',
        fullName: 'X',
        sourceId: 'fb_ads',
        assignToSaleId: seeds.saleCs1A.id,
      }),
    });
    const { lead } = await createRes.json();
    await authedFetch(app, env, seeds.saleCs1A.id, `/api/v1/leads/${lead.id}/accept`, {
      method: 'POST',
    });
    const payload = {
      vehicleModelId: 'feliz-2025',
      color: 'Đen',
      salePrice: 32500000,
      paymentMethod: 'cash' as const,
    };
    await authedFetch(app, env, seeds.saleCs1A.id, `/api/v1/leads/${lead.id}/close-purchase`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const res2 = await authedFetch(
      app,
      env,
      seeds.saleCs1A.id,
      `/api/v1/leads/${lead.id}/close-purchase`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload),
      },
    );
    expect(res2.status).toBe(409);
  });
});
```

### Task 6.15: Run the full leads test suite

- [ ] **Step 1:**

Run: `pnpm --filter @crm/api test -- leads.test.ts`

Expected: all tests green. If anything fails, debug the service logic before proceeding.

### Task 6.16: Run the full api test suite

- [ ] **Step 1:**

Run: `pnpm --filter @crm/api test`

Expected: unit + all integration tests green.

### Task 6.17: Commit leads module

- [ ] **Step 1:**

```bash
git add apps/api/src/modules/leads/ apps/api/src/modules/customers/repo.ts apps/api/src/app.ts apps/api/src/__tests__/
git commit -m "feat(api): leads module — CRUD, assign/accept/status/note/priority/close-purchase, RBAC, full test coverage"
```

---

## Phase 7 — Web foundation (tasks 7.1–7.14)

Goal: React + Vite + Tailwind + shadcn/ui + TanStack Router + Query scaffolded and running at `http://localhost:5173`. Auth context, API client, protected routes, minimal app shell. No business pages yet.

### Task 7.1: Create web package

**Files:**
- Create: `apps/web/package.json`
- Create: `apps/web/tsconfig.json`
- Create: `apps/web/tsconfig.node.json`
- Create: `apps/web/vite.config.ts`
- Create: `apps/web/index.html`
- Create: `apps/web/src/main.tsx`
- Create: `apps/web/src/env.ts`

- [ ] **Step 1: package.json**

```json
{
  "name": "@crm/web",
  "version": "0.1.0",
  "private": true,
  "type": "module",
  "scripts": {
    "dev": "vite --port 5173 --host",
    "build": "tsc -b && vite build",
    "preview": "vite preview",
    "typecheck": "tsc -b --noEmit",
    "lint": "eslint src --ext .ts,.tsx",
    "test": "vitest run",
    "test:watch": "vitest"
  },
  "dependencies": {
    "react": "18.3.1",
    "react-dom": "18.3.1",
    "@tanstack/react-query": "5.59.0",
    "@tanstack/react-router": "1.58.15",
    "zod": "3.23.8",
    "@crm/shared": "workspace:*",
    "clsx": "2.1.1",
    "tailwind-merge": "2.5.2",
    "lucide-react": "0.447.0",
    "class-variance-authority": "0.7.0"
  },
  "devDependencies": {
    "@types/react": "18.3.11",
    "@types/react-dom": "18.3.0",
    "@vitejs/plugin-react": "4.3.1",
    "vite": "5.4.8",
    "typescript": "5.6.2",
    "vitest": "2.1.2",
    "@testing-library/react": "16.0.1",
    "@testing-library/user-event": "14.5.2",
    "@testing-library/jest-dom": "6.5.0",
    "jsdom": "25.0.1",
    "tailwindcss": "3.4.13",
    "postcss": "8.4.47",
    "autoprefixer": "10.4.20",
    "@tanstack/router-plugin": "1.58.15"
  }
}
```

- [ ] **Step 2: tsconfig.json**

```json
{
  "extends": "../../tsconfig.base.json",
  "compilerOptions": {
    "target": "ES2022",
    "lib": ["ES2022", "DOM", "DOM.Iterable"],
    "module": "ESNext",
    "skipLibCheck": true,
    "moduleResolution": "Bundler",
    "allowImportingTsExtensions": false,
    "resolveJsonModule": true,
    "isolatedModules": true,
    "jsx": "react-jsx",
    "strict": true,
    "noEmit": true,
    "types": ["vitest/globals", "@testing-library/jest-dom"],
    "baseUrl": ".",
    "paths": {
      "@/*": ["./src/*"]
    }
  },
  "include": ["src"],
  "references": [{ "path": "./tsconfig.node.json" }]
}
```

- [ ] **Step 3: tsconfig.node.json**

```json
{
  "compilerOptions": {
    "composite": true,
    "skipLibCheck": true,
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "allowSyntheticDefaultImports": true,
    "strict": true
  },
  "include": ["vite.config.ts"]
}
```

- [ ] **Step 4: vite.config.ts**

```ts
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: { '@': path.resolve(__dirname, './src') },
  },
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:8787',
        changeOrigin: true,
      },
    },
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    globals: true,
  },
});
```

- [ ] **Step 5: index.html**

```html
<!doctype html>
<html lang="vi">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <link rel="icon" type="image/svg+xml" href="/vite.svg" />
    <title>CRM VinFast Việt Hùng</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>
```

- [ ] **Step 6: src/main.tsx**

```tsx
import React from 'react';
import ReactDOM from 'react-dom/client';
import { RouterProvider } from '@tanstack/react-router';
import { QueryClientProvider } from '@tanstack/react-query';
import { router } from './router';
import { queryClient } from './lib/queryClient';
import { AuthProvider } from './contexts/AuthContext';
import './styles/globals.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <RouterProvider router={router} />
      </AuthProvider>
    </QueryClientProvider>
  </React.StrictMode>,
);
```

- [ ] **Step 7: src/env.ts**

```ts
export const API_BASE = import.meta.env.VITE_API_URL ?? '/api/v1';
```

- [ ] **Step 8: Install**

Run: `pnpm install`

### Task 7.2: Tailwind + shadcn setup

**Files:**
- Create: `apps/web/tailwind.config.ts`
- Create: `apps/web/postcss.config.cjs`
- Create: `apps/web/src/styles/globals.css`
- Create: `apps/web/components.json`
- Create: `apps/web/src/lib/utils.ts`

- [ ] **Step 1: tailwind.config.ts**

```ts
import type { Config } from 'tailwindcss';

const config: Config = {
  darkMode: ['class'],
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        background: 'hsl(var(--background))',
        foreground: 'hsl(var(--foreground))',
        border: 'hsl(var(--border))',
        input: 'hsl(var(--input))',
        ring: 'hsl(var(--ring))',
        primary: {
          DEFAULT: 'hsl(var(--primary))',
          foreground: 'hsl(var(--primary-foreground))',
        },
        muted: {
          DEFAULT: 'hsl(var(--muted))',
          foreground: 'hsl(var(--muted-foreground))',
        },
        destructive: {
          DEFAULT: 'hsl(var(--destructive))',
          foreground: 'hsl(var(--destructive-foreground))',
        },
      },
      fontFamily: {
        sans: ['Inter', 'Be Vietnam Pro', 'ui-sans-serif', 'system-ui'],
      },
    },
  },
  plugins: [],
};

export default config;
```

- [ ] **Step 2: postcss.config.cjs**

```js
module.exports = {
  plugins: {
    tailwindcss: {},
    autoprefixer: {},
  },
};
```

- [ ] **Step 3: src/styles/globals.css**

```css
@tailwind base;
@tailwind components;
@tailwind utilities;

@layer base {
  :root {
    --background: 0 0% 100%;
    --foreground: 222 47% 11%;
    --border: 214 32% 91%;
    --input: 214 32% 91%;
    --ring: 215 20% 65%;
    --primary: 221 83% 53%; /* VinFast blue */
    --primary-foreground: 210 40% 98%;
    --muted: 210 40% 96%;
    --muted-foreground: 215 16% 47%;
    --destructive: 0 84% 60%;
    --destructive-foreground: 210 40% 98%;
  }

  .dark {
    --background: 222 47% 11%;
    --foreground: 210 40% 98%;
    --border: 217 33% 18%;
    --input: 217 33% 18%;
    --ring: 215 20% 65%;
    --primary: 217 91% 60%;
    --primary-foreground: 222 47% 11%;
    --muted: 217 33% 18%;
    --muted-foreground: 215 20% 65%;
    --destructive: 0 63% 31%;
    --destructive-foreground: 210 40% 98%;
  }

  * {
    @apply border-border;
  }
  body {
    @apply bg-background text-foreground font-sans antialiased;
  }
}
```

- [ ] **Step 4: components.json**

```json
{
  "$schema": "https://ui.shadcn.com/schema.json",
  "style": "default",
  "rsc": false,
  "tsx": true,
  "tailwind": {
    "config": "tailwind.config.ts",
    "css": "src/styles/globals.css",
    "baseColor": "slate",
    "cssVariables": true
  },
  "aliases": {
    "components": "@/components",
    "utils": "@/lib/utils"
  }
}
```

- [ ] **Step 5: src/lib/utils.ts**

```ts
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
```

### Task 7.3: shadcn UI primitives (minimal set)

**Files:**
- Create: `apps/web/src/components/ui/button.tsx`
- Create: `apps/web/src/components/ui/input.tsx`
- Create: `apps/web/src/components/ui/label.tsx`
- Create: `apps/web/src/components/ui/badge.tsx`
- Create: `apps/web/src/components/ui/dialog.tsx`
- Create: `apps/web/src/components/ui/card.tsx`

- [ ] **Step 1:** Use shadcn CLI or copy these from the shadcn/ui docs. The `button`, `input`, `label`, `badge`, `card`, and `dialog` components from `ui.shadcn.com/docs/components/*` are sufficient. For agents executing the plan: run

```bash
cd apps/web
npx shadcn@latest add button input label badge dialog card dropdown-menu select textarea table sheet skeleton
```

Accept defaults. Commit the generated files under `src/components/ui/`.

- [ ] **Step 2: Verify typecheck**

Run: `pnpm --filter @crm/web typecheck`

Expected: no errors.

### Task 7.4: Query client + API client

**Files:**
- Create: `apps/web/src/lib/queryClient.ts`
- Create: `apps/web/src/lib/api.ts`

- [ ] **Step 1: queryClient.ts**

```ts
import { QueryClient } from '@tanstack/react-query';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      retry: 1,
      staleTime: 30_000,
    },
  },
});
```

- [ ] **Step 2: api.ts**

```ts
import { API_BASE } from '@/env';

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: unknown,
  ) {
    super(message);
  }
}

export async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    credentials: 'include',
    headers: {
      'content-type': 'application/json',
      ...(init?.headers ?? {}),
    },
    ...init,
  });
  const text = await res.text();
  const body = text ? JSON.parse(text) : {};
  if (!res.ok) {
    const err = body?.error ?? { code: 'unknown', message: 'Unknown error' };
    throw new ApiError(res.status, err.code, err.message, err.details);
  }
  return body as T;
}

export const api = {
  get: <T>(path: string) => apiFetch<T>(path),
  post: <T>(path: string, body: unknown) =>
    apiFetch<T>(path, { method: 'POST', body: JSON.stringify(body) }),
  patch: <T>(path: string, body: unknown) =>
    apiFetch<T>(path, { method: 'PATCH', body: JSON.stringify(body) }),
  delete: <T>(path: string) => apiFetch<T>(path, { method: 'DELETE' }),
};
```

### Task 7.5: Auth context + useAuth hook

**Files:**
- Create: `apps/web/src/contexts/AuthContext.tsx`
- Create: `apps/web/src/hooks/useAuth.ts`

- [ ] **Step 1: AuthContext.tsx**

```tsx
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { api, ApiError } from '@/lib/api';

export interface AuthUser {
  id: string;
  username: string;
  role: 'super_admin' | 'admin' | 'marketing' | 'sale';
  branchId: string | null;
  fullName: string;
  displayName: string;
  mustChangePassword: boolean;
  telegramChatId: string | null;
}

interface AuthContextValue {
  user: AuthUser | null;
  loading: boolean;
  login: (username: string, password: string) => Promise<AuthUser>;
  logout: () => Promise<void>;
  refresh: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);

  async function refresh() {
    try {
      const body = await api.get<{ user: AuthUser }>('/auth/me');
      setUser(body.user);
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) {
        setUser(null);
      } else {
        console.error(e);
      }
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    refresh();
  }, []);

  async function login(username: string, password: string) {
    const body = await api.post<{ user: AuthUser }>('/auth/login', { username, password });
    setUser(body.user);
    return body.user;
  }

  async function logout() {
    await api.post('/auth/logout', {});
    setUser(null);
  }

  return (
    <AuthContext.Provider value={{ user, loading, login, logout, refresh }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuthContext() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuthContext must be used within AuthProvider');
  return ctx;
}
```

- [ ] **Step 2: hooks/useAuth.ts**

```ts
export { useAuthContext as useAuth } from '@/contexts/AuthContext';
```

### Task 7.6: Router + routes

**Files:**
- Create: `apps/web/src/router.tsx`

- [ ] **Step 1:**

```tsx
import {
  createRouter,
  createRoute,
  createRootRoute,
  Outlet,
  Navigate,
} from '@tanstack/react-router';
import { LoginPage } from '@/pages/LoginPage';
import { ChangePasswordPage } from '@/pages/ChangePasswordPage';
import { LeadsPage } from '@/pages/LeadsPage';
import { PlaceholderHomePage } from '@/pages/PlaceholderHomePage';
import { ProtectedRoute } from '@/components/auth/ProtectedRoute';
import { AppShell } from '@/components/layout/AppShell';

const rootRoute = createRootRoute({ component: () => <Outlet /> });

const loginRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/login',
  component: LoginPage,
});

const changePasswordRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/change-password',
  component: () => (
    <ProtectedRoute allowMustChange>
      <ChangePasswordPage />
    </ProtectedRoute>
  ),
});

const appRoute = createRoute({
  getParentRoute: () => rootRoute,
  id: 'app',
  component: () => (
    <ProtectedRoute>
      <AppShell>
        <Outlet />
      </AppShell>
    </ProtectedRoute>
  ),
});

const indexRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/',
  component: PlaceholderHomePage,
});

const leadsRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/leads',
  component: LeadsPage,
});

const routeTree = rootRoute.addChildren([
  loginRoute,
  changePasswordRoute,
  appRoute.addChildren([indexRoute, leadsRoute]),
]);

export const router = createRouter({ routeTree });

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
}
```

### Task 7.7: Protected route component

**Files:**
- Create: `apps/web/src/components/auth/ProtectedRoute.tsx`

- [ ] **Step 1:**

```tsx
import type { ReactNode } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { Navigate } from '@tanstack/react-router';

interface Props {
  children: ReactNode;
  /** When true, allow access even if mustChangePassword=true (used by the change-password page itself). */
  allowMustChange?: boolean;
}

export function ProtectedRoute({ children, allowMustChange }: Props) {
  const { user, loading } = useAuth();

  if (loading) {
    return <div className="p-8 text-muted-foreground">Đang tải…</div>;
  }

  if (!user) {
    return <Navigate to="/login" />;
  }

  if (user.mustChangePassword && !allowMustChange) {
    return <Navigate to="/change-password" />;
  }

  return <>{children}</>;
}
```

### Task 7.8: App shell — TopBar + Sidebar

**Files:**
- Create: `apps/web/src/components/layout/AppShell.tsx`
- Create: `apps/web/src/components/layout/TopBar.tsx`
- Create: `apps/web/src/components/layout/Sidebar.tsx`

- [ ] **Step 1: AppShell.tsx**

```tsx
import type { ReactNode } from 'react';
import { TopBar } from './TopBar';
import { Sidebar } from './Sidebar';

export function AppShell({ children }: { children: ReactNode }) {
  return (
    <div className="flex h-screen flex-col">
      <TopBar />
      <div className="flex flex-1 overflow-hidden">
        <Sidebar />
        <main className="flex-1 overflow-y-auto bg-muted/20 p-6">{children}</main>
      </div>
    </div>
  );
}
```

- [ ] **Step 2: TopBar.tsx**

```tsx
import { useAuth } from '@/hooks/useAuth';
import { Button } from '@/components/ui/button';
import { LogOut } from 'lucide-react';
import { useNavigate } from '@tanstack/react-router';

export function TopBar() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  async function handleLogout() {
    await logout();
    navigate({ to: '/login' });
  }

  return (
    <header className="flex h-14 items-center justify-between border-b bg-background px-6">
      <div className="font-semibold">CRM VinFast Việt Hùng</div>
      <div className="flex items-center gap-4 text-sm">
        <span className="text-muted-foreground">
          {user?.displayName} ({user?.role})
        </span>
        <Button variant="ghost" size="sm" onClick={handleLogout}>
          <LogOut className="mr-2 h-4 w-4" /> Đăng xuất
        </Button>
      </div>
    </header>
  );
}
```

- [ ] **Step 3: Sidebar.tsx**

```tsx
import { Link } from '@tanstack/react-router';
import { Home, Users as UsersIcon, List } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { cn } from '@/lib/utils';

interface NavItem {
  to: string;
  label: string;
  icon: typeof Home;
  roles: Array<'super_admin' | 'admin' | 'marketing' | 'sale'>;
}

const NAV: NavItem[] = [
  { to: '/', label: 'Tổng quan', icon: Home, roles: ['super_admin', 'admin', 'marketing', 'sale'] },
  { to: '/leads', label: 'Lead', icon: List, roles: ['super_admin', 'admin', 'marketing', 'sale'] },
  // users mgmt route deferred to sub-plan 4
];

export function Sidebar() {
  const { user } = useAuth();
  if (!user) return null;
  const items = NAV.filter((i) => i.roles.includes(user.role));

  return (
    <aside className="w-60 border-r bg-background p-4">
      <nav className="flex flex-col gap-1">
        {items.map((item) => {
          const Icon = item.icon;
          return (
            <Link
              key={item.to}
              to={item.to}
              className={cn(
                'flex items-center gap-3 rounded-md px-3 py-2 text-sm text-foreground hover:bg-muted',
              )}
              activeProps={{ className: 'bg-muted font-semibold' }}
            >
              <Icon className="h-4 w-4" />
              {item.label}
            </Link>
          );
        })}
      </nav>
    </aside>
  );
}
```

### Task 7.9: Placeholder home page

**Files:**
- Create: `apps/web/src/pages/PlaceholderHomePage.tsx`

- [ ] **Step 1:**

```tsx
import { useAuth } from '@/hooks/useAuth';
import { Card } from '@/components/ui/card';

export function PlaceholderHomePage() {
  const { user } = useAuth();
  return (
    <div className="mx-auto max-w-4xl">
      <h1 className="mb-4 text-2xl font-bold">Xin chào, {user?.fullName}</h1>
      <Card className="p-6">
        <p className="text-muted-foreground">
          Dashboard sẽ được xây dựng ở Sub-plan 3. Hiện tại anh/chị có thể vào mục{' '}
          <strong>Lead</strong> để quản lý khách hàng.
        </p>
      </Card>
    </div>
  );
}
```

### Task 7.10: Test setup + smoke test for AuthProvider

**Files:**
- Create: `apps/web/src/test/setup.ts`
- Create: `apps/web/src/contexts/AuthContext.test.tsx`

- [ ] **Step 1: setup.ts**

```ts
import '@testing-library/jest-dom';
```

- [ ] **Step 2: smoke test**

```tsx
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { AuthProvider, useAuthContext } from './AuthContext';

vi.mock('@/lib/api', () => ({
  api: {
    get: vi.fn(async () => ({
      user: {
        id: 'u1',
        username: 'ceo',
        role: 'super_admin',
        branchId: null,
        fullName: 'CEO',
        displayName: 'CEO',
        mustChangePassword: false,
        telegramChatId: null,
      },
    })),
    post: vi.fn(),
  },
  ApiError: class extends Error { constructor(public status: number, public code: string, m: string) { super(m); } },
}));

function Peek() {
  const { user, loading } = useAuthContext();
  if (loading) return <div>loading</div>;
  return <div>{user?.username ?? 'anon'}</div>;
}

describe('AuthProvider', () => {
  it('loads /me on mount and exposes user', async () => {
    render(
      <AuthProvider>
        <Peek />
      </AuthProvider>,
    );
    await waitFor(() => expect(screen.getByText('ceo')).toBeInTheDocument());
  });
});
```

- [ ] **Step 3: Run**

Run: `pnpm --filter @crm/web test`

Expected: pass.

### Task 7.11: Verify dev server boots

- [ ] **Step 1:**

Run: `pnpm --filter @crm/web dev`

In a second terminal, verify: `curl -s http://localhost:5173/` returns HTML containing `<div id="root">`.

Kill the dev server (Ctrl-C).

### Task 7.12: Commit web foundation

- [ ] **Step 1:**

```bash
git add apps/web/ pnpm-lock.yaml
git commit -m "feat(web): React+Vite+Tailwind+shadcn foundation with auth context, router, app shell"
```

---

## Phase 8 — Web Auth Pages (tasks 8.1–8.6)

Goal: working Login and Change-Password pages. Forced change-password flow. Tests render the forms.

### Task 8.1: Login page

**Files:**
- Create: `apps/web/src/pages/LoginPage.tsx`

- [ ] **Step 1:**

```tsx
import { useState, type FormEvent } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { useAuth } from '@/hooks/useAuth';
import { ApiError } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card } from '@/components/ui/card';

export function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const user = await login(username, password);
      if (user.mustChangePassword) {
        navigate({ to: '/change-password' });
      } else {
        navigate({ to: '/' });
      }
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.status === 401 ? 'Sai tên đăng nhập hoặc mật khẩu' : err.message);
      } else {
        setError('Lỗi không xác định');
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-muted/20 p-4">
      <Card className="w-full max-w-sm p-6">
        <h1 className="mb-6 text-center text-xl font-semibold">Đăng nhập CRM</h1>
        <form onSubmit={onSubmit} className="space-y-4">
          <div>
            <Label htmlFor="username">Tên đăng nhập</Label>
            <Input
              id="username"
              autoFocus
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              required
            />
          </div>
          <div>
            <Label htmlFor="password">Mật khẩu</Label>
            <Input
              id="password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </div>
          {error && <p className="text-sm text-destructive">{error}</p>}
          <Button type="submit" className="w-full" disabled={submitting}>
            {submitting ? 'Đang đăng nhập…' : 'Đăng nhập'}
          </Button>
        </form>
      </Card>
    </div>
  );
}
```

### Task 8.2: Change password page (forced flow)

**Files:**
- Create: `apps/web/src/pages/ChangePasswordPage.tsx`

- [ ] **Step 1:**

```tsx
import { useState, type FormEvent } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { useAuth } from '@/hooks/useAuth';
import { api, ApiError } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card } from '@/components/ui/card';

export function ChangePasswordPage() {
  const { user, refresh } = useAuth();
  const navigate = useNavigate();
  const [oldPassword, setOldPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (newPassword !== confirm) {
      setError('Mật khẩu xác nhận không khớp');
      return;
    }
    if (newPassword.length < 6) {
      setError('Mật khẩu mới tối thiểu 6 ký tự');
      return;
    }
    setSubmitting(true);
    try {
      await api.post('/auth/change-password', { oldPassword, newPassword });
      await refresh();
      navigate({ to: '/' });
    } catch (err) {
      if (err instanceof ApiError) setError(err.message);
      else setError('Lỗi không xác định');
    } finally {
      setSubmitting(false);
    }
  }

  const forced = user?.mustChangePassword;

  return (
    <div className="flex min-h-screen items-center justify-center bg-muted/20 p-4">
      <Card className="w-full max-w-sm p-6">
        <h1 className="mb-2 text-center text-xl font-semibold">Đổi mật khẩu</h1>
        {forced && (
          <p className="mb-4 text-center text-sm text-muted-foreground">
            Đây là lần đầu đăng nhập — vui lòng đổi mật khẩu trước khi tiếp tục.
          </p>
        )}
        <form onSubmit={onSubmit} className="space-y-4">
          <div>
            <Label htmlFor="old">Mật khẩu hiện tại</Label>
            <Input
              id="old"
              type="password"
              value={oldPassword}
              onChange={(e) => setOldPassword(e.target.value)}
              required
            />
          </div>
          <div>
            <Label htmlFor="new">Mật khẩu mới</Label>
            <Input
              id="new"
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              required
              minLength={6}
            />
          </div>
          <div>
            <Label htmlFor="confirm">Xác nhận mật khẩu mới</Label>
            <Input
              id="confirm"
              type="password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              required
              minLength={6}
            />
          </div>
          {error && <p className="text-sm text-destructive">{error}</p>}
          <Button type="submit" className="w-full" disabled={submitting}>
            {submitting ? 'Đang đổi…' : 'Đổi mật khẩu'}
          </Button>
        </form>
      </Card>
    </div>
  );
}
```

### Task 8.3: LoginPage smoke test

**Files:**
- Create: `apps/web/src/pages/LoginPage.test.tsx`

- [ ] **Step 1:**

```tsx
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { LoginPage } from './LoginPage';
import { AuthProvider } from '@/contexts/AuthContext';

const loginMock = vi.fn(async () => ({
  id: 'u1',
  username: 'ceo',
  role: 'super_admin' as const,
  branchId: null,
  fullName: 'CEO',
  displayName: 'CEO',
  mustChangePassword: false,
  telegramChatId: null,
}));

vi.mock('@/lib/api', () => ({
  api: {
    get: vi.fn(async () => {
      throw new ApiError(401, 'unauthorized', 'no cookie');
    }),
    post: vi.fn(async () => ({ user: null })),
  },
  ApiError: class ApiError extends Error {
    constructor(public status: number, public code: string, m: string) {
      super(m);
    }
  },
}));

vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({
    user: null,
    loading: false,
    login: loginMock,
    logout: vi.fn(),
    refresh: vi.fn(),
  }),
}));

vi.mock('@tanstack/react-router', () => ({
  useNavigate: () => vi.fn(),
}));

class ApiError extends Error {
  constructor(public status: number, public code: string, m: string) {
    super(m);
  }
}

describe('LoginPage', () => {
  it('submits username and password', async () => {
    render(
      <AuthProvider>
        <LoginPage />
      </AuthProvider>,
    );
    await userEvent.type(screen.getByLabelText('Tên đăng nhập'), 'ceo');
    await userEvent.type(screen.getByLabelText('Mật khẩu'), 'ChangeMe123');
    await userEvent.click(screen.getByRole('button', { name: /đăng nhập/i }));
    expect(loginMock).toHaveBeenCalledWith('ceo', 'ChangeMe123');
  });
});
```

- [ ] **Step 2: Run**

Run: `pnpm --filter @crm/web test`

Expected: pass.

### Task 8.4: Register login and change-password routes in router (already done in Task 7.6 — verify)

- [ ] **Step 1:** Open `apps/web/src/router.tsx` and confirm both routes are children of `rootRoute`. No code change needed.

### Task 8.5: Manual smoke — login + change password against API

- [ ] **Step 1: Start both dev servers**

In two terminals:
```bash
pnpm --filter @crm/api dev
# and
pnpm --filter @crm/web dev
```

- [ ] **Step 2: In browser:**
1. Open http://localhost:5173/login
2. Log in with `ceo` / `ChangeMe123`
3. Should redirect to `/change-password`
4. Enter old `ChangeMe123`, new `NewCeoPass1`, confirm
5. Should redirect to `/` placeholder home
6. Log out, log in again with new password — should go straight to home.

Stop servers.

### Task 8.6: Commit web auth pages

- [ ] **Step 1:**

```bash
git add apps/web/src/pages/LoginPage.tsx apps/web/src/pages/ChangePasswordPage.tsx apps/web/src/pages/LoginPage.test.tsx
git commit -m "feat(web): login and forced change-password pages"
```

---

## Phase 9 — Web Lead Pages (tasks 9.1–9.18)

Goal: complete lead management UX — list with filters, detail drawer, create dialog with duplicate warning, status change, close purchase, notes. Responsive table + mobile card.

### Task 9.1: Lead API hooks

**Files:**
- Create: `apps/web/src/hooks/useLeads.ts`
- Create: `apps/web/src/hooks/useSales.ts`
- Create: `apps/web/src/hooks/useLeadSources.ts`
- Create: `apps/web/src/hooks/useVehicleModels.ts`

- [ ] **Step 1: useLeads.ts**

```ts
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';

export interface LeadListItem {
  lead: {
    id: string;
    status: string;
    priority: string;
    assignedSaleId: string | null;
    branchId: string | null;
    receivedAt: number;
    lastStatusAt: number;
    saleNote: string | null;
    adminNote: string | null;
  };
  customer: {
    id: string;
    phone: string;
    fullName: string | null;
    area: string | null;
  };
}

export interface LeadsListResponse {
  leads: LeadListItem[];
  pagination: { page: number; pageSize: number; total: number };
}

export function useLeadsList(filters: Record<string, string | number | undefined>) {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(filters)) {
    if (v !== undefined && v !== '') params.set(k, String(v));
  }
  return useQuery({
    queryKey: ['leads', Object.fromEntries(params)],
    queryFn: () => api.get<LeadsListResponse>(`/leads?${params.toString()}`),
  });
}

export function useLeadDetail(id: string | null) {
  return useQuery({
    enabled: !!id,
    queryKey: ['leads', 'detail', id],
    queryFn: () => api.get<any>(`/leads/${id}`),
  });
}

export function useCreateLead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: any) => api.post<{ lead: any; duplicateWarning: any }>('/leads', input),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['leads'] }),
  });
}

export function useAcceptLead(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.post<{ ok: true }>(`/leads/${id}/accept`, {}),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['leads'] }),
  });
}

export function useChangeStatus(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { status: string; note?: string | null }) =>
      api.post<{ ok: true }>(`/leads/${id}/status`, input),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['leads'] }),
  });
}

export function useAssignLead(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (saleId: string) => api.post<{ ok: true }>(`/leads/${id}/assign`, { saleId }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['leads'] }),
  });
}

export function useClosePurchase(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: {
      vehicleModelId: string;
      color: string;
      salePrice: number;
      paymentMethod: 'cash' | 'installment';
      invoiceNumber?: string | null;
    }) => api.post<{ lead: any }>(`/leads/${id}/close-purchase`, input),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['leads'] }),
  });
}

export function useAddNote(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { content: string; type: 'sale' | 'admin' }) =>
      api.post<{ ok: true }>(`/leads/${id}/note`, input),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['leads'] }),
  });
}
```

- [ ] **Step 2: useSales.ts**

```ts
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';

export interface SaleWithLoad {
  id: string;
  displayName: string;
  branchId: string | null;
  activeLeadCount: number;
}

export function useSalesWithLoad() {
  return useQuery({
    queryKey: ['users', 'sales-with-load'],
    queryFn: () => api.get<{ sales: SaleWithLoad[] }>('/users/sales-with-load'),
    staleTime: 30_000,
  });
}
```

- [ ] **Step 3: useLeadSources.ts**

```ts
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';

/** Sources are served from a (stub) endpoint for now — we can serve from a static map until /lead-sources is added. */
const SEED_SOURCES = [
  { id: 'fb_ads', name: 'FB Ads' },
  { id: 'comment_fb', name: 'Comment FB' },
  { id: 'inbox_fb', name: 'Inbox FB' },
  { id: 'zalo', name: 'Zalo OA' },
  { id: 'call_in', name: 'Gọi đến' },
  { id: 'website', name: 'Website' },
  { id: 'referral', name: 'Giới thiệu' },
  { id: 'tiktok', name: 'TikTok' },
  { id: 'event', name: 'Sự kiện' },
  { id: 'old_customer', name: 'Khách cũ' },
  { id: 'carry_over', name: 'Chuyển tháng' },
];

export function useLeadSources() {
  return useQuery({
    queryKey: ['lead-sources'],
    queryFn: async () => SEED_SOURCES,
    staleTime: Infinity,
  });
}
```

> **Note for implementer:** When `/lead-sources` endpoint is added in sub-plan 4's admin page, swap this hook to fetch from API.

- [ ] **Step 4: useVehicleModels.ts**

Same pattern with seeded static list matching `packages/db/src/seeds/minimal.ts`.

```ts
import { useQuery } from '@tanstack/react-query';

const SEED_VEHICLES = [
  { id: 'feliz-s', name: 'Feliz S' },
  { id: 'feliz-2025', name: 'Feliz 2025' },
  { id: 'evo-lite', name: 'Evo Lite' },
  { id: 'evo-grand', name: 'Evo Grand' },
  { id: 'evo-max', name: 'Evo Max' },
  { id: 'klara-s', name: 'Klara S' },
  { id: 'klara-a2', name: 'Klara A2' },
  { id: 'vento-neo', name: 'Vento Neo' },
  { id: 'theon-s', name: 'Theon S' },
  { id: 'tempest', name: 'Tempest' },
];

export function useVehicleModels() {
  return useQuery({
    queryKey: ['vehicle-models'],
    queryFn: async () => SEED_VEHICLES,
    staleTime: Infinity,
  });
}
```

### Task 9.2: Status and priority constants + display helpers

**Files:**
- Create: `apps/web/src/components/leads/status.ts`

- [ ] **Step 1:**

```ts
export const STATUS_LABELS: Record<string, string> = {
  uncontacted: 'Chưa tiếp nhận',
  new: 'Nhận thông tin',
  no_answer: 'Không gọi được',
  considering: 'Cân nhắc thêm',
  visited: 'Đến cửa hàng',
  closing: 'Đang chốt',
  installment: 'Trả góp',
  deposit: 'Cọc xe',
  waiting_stock: 'Đợi hàng về',
  purchased: 'Đã mua',
  lost: 'Không mua',
};

export const STATUS_COLORS: Record<string, string> = {
  uncontacted: 'bg-red-100 text-red-700',
  new: 'bg-blue-100 text-blue-700',
  no_answer: 'bg-gray-200 text-gray-700',
  considering: 'bg-orange-100 text-orange-700',
  visited: 'bg-sky-100 text-sky-700',
  closing: 'bg-purple-100 text-purple-700',
  installment: 'bg-violet-100 text-violet-700',
  deposit: 'bg-indigo-100 text-indigo-700',
  waiting_stock: 'bg-yellow-100 text-yellow-700',
  purchased: 'bg-green-100 text-green-700',
  lost: 'bg-gray-300 text-gray-800',
};

export const PRIORITY_EMOJI: Record<string, string> = {
  hot: '🔴',
  warm: '🟡',
  cold: '🔵',
};
export const PRIORITY_LABEL: Record<string, string> = {
  hot: 'Nóng',
  warm: 'Ấm',
  cold: 'Lạnh',
};

/** List of selectable next statuses from current (excludes terminal + self + uncontacted). */
export const SELECTABLE_STATUSES = [
  'new',
  'no_answer',
  'considering',
  'visited',
  'closing',
  'installment',
  'deposit',
  'waiting_stock',
  'lost',
];
```

### Task 9.3: LeadFilters component

**Files:**
- Create: `apps/web/src/components/leads/LeadFilters.tsx`

- [ ] **Step 1:**

```tsx
import { Input } from '@/components/ui/input';
import { STATUS_LABELS } from './status';

interface Props {
  value: { status?: string; priority?: string; q?: string };
  onChange: (v: Props['value']) => void;
}

export function LeadFilters({ value, onChange }: Props) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <select
        className="rounded-md border px-3 py-2 text-sm"
        value={value.status ?? ''}
        onChange={(e) => onChange({ ...value, status: e.target.value || undefined })}
      >
        <option value="">Tất cả trạng thái</option>
        {Object.entries(STATUS_LABELS).map(([k, l]) => (
          <option key={k} value={k}>
            {l}
          </option>
        ))}
      </select>
      <select
        className="rounded-md border px-3 py-2 text-sm"
        value={value.priority ?? ''}
        onChange={(e) => onChange({ ...value, priority: e.target.value || undefined })}
      >
        <option value="">Tất cả ưu tiên</option>
        <option value="hot">🔴 Nóng</option>
        <option value="warm">🟡 Ấm</option>
        <option value="cold">🔵 Lạnh</option>
      </select>
      <Input
        placeholder="Tìm SDT/tên…"
        value={value.q ?? ''}
        onChange={(e) => onChange({ ...value, q: e.target.value || undefined })}
        className="w-60"
      />
    </div>
  );
}
```

### Task 9.4: LeadList table + LeadRow

**Files:**
- Create: `apps/web/src/components/leads/LeadList.tsx`

- [ ] **Step 1:**

```tsx
import type { LeadListItem } from '@/hooks/useLeads';
import { Badge } from '@/components/ui/badge';
import { STATUS_LABELS, STATUS_COLORS, PRIORITY_EMOJI } from './status';
import { cn } from '@/lib/utils';

interface Props {
  items: LeadListItem[];
  onOpen: (leadId: string) => void;
}

function daysSince(ts: number) {
  return Math.floor((Date.now() - ts) / 86400000);
}

export function LeadList({ items, onOpen }: Props) {
  if (items.length === 0) {
    return <div className="p-8 text-center text-muted-foreground">Chưa có lead nào.</div>;
  }
  return (
    <div className="overflow-x-auto rounded-md border bg-background">
      <table className="w-full text-sm">
        <thead className="bg-muted/50 text-left">
          <tr>
            <th className="px-3 py-2">Ưu tiên</th>
            <th className="px-3 py-2">Tên</th>
            <th className="px-3 py-2">SDT</th>
            <th className="px-3 py-2">Trạng thái</th>
            <th className="px-3 py-2">Ngày nhận</th>
            <th className="px-3 py-2">Tồn</th>
          </tr>
        </thead>
        <tbody>
          {items.map(({ lead, customer }) => {
            const d = daysSince(lead.lastStatusAt);
            return (
              <tr
                key={lead.id}
                onClick={() => onOpen(lead.id)}
                className="cursor-pointer border-t hover:bg-muted/30"
              >
                <td className="px-3 py-2">{PRIORITY_EMOJI[lead.priority]}</td>
                <td className="px-3 py-2">{customer.fullName ?? '—'}</td>
                <td className="px-3 py-2 font-mono">{customer.phone}</td>
                <td className="px-3 py-2">
                  <Badge className={cn(STATUS_COLORS[lead.status])}>
                    {STATUS_LABELS[lead.status] ?? lead.status}
                  </Badge>
                </td>
                <td className="px-3 py-2 text-muted-foreground">
                  {new Date(lead.receivedAt).toLocaleDateString('vi-VN')}
                </td>
                <td className={cn('px-3 py-2', d > 1 ? 'font-semibold text-red-600' : 'text-muted-foreground')}>
                  {d}d
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
```

### Task 9.5: Create Lead Dialog

**Files:**
- Create: `apps/web/src/components/leads/CreateLeadDialog.tsx`

- [ ] **Step 1:**

```tsx
import { useEffect, useState, type FormEvent } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useCreateLead } from '@/hooks/useLeads';
import { useSalesWithLoad } from '@/hooks/useSales';
import { useLeadSources } from '@/hooks/useLeadSources';
import { api, ApiError } from '@/lib/api';

export function CreateLeadDialog() {
  const [open, setOpen] = useState(false);
  const [phone, setPhone] = useState('');
  const [fullName, setFullName] = useState('');
  const [area, setArea] = useState('');
  const [sourceId, setSourceId] = useState('fb_ads');
  const [priority, setPriority] = useState<'hot' | 'warm' | 'cold'>('warm');
  const [assignToSaleId, setAssignToSaleId] = useState<string>('');
  const [dupWarning, setDupWarning] = useState<any | null>(null);
  const [checking, setChecking] = useState(false);
  const [mergeCustomerId, setMergeCustomerId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const sales = useSalesWithLoad();
  const sources = useLeadSources();
  const create = useCreateLead();

  // Debounced duplicate check on phone
  useEffect(() => {
    if (!phone || phone.length < 9) {
      setDupWarning(null);
      return;
    }
    const timer = setTimeout(async () => {
      setChecking(true);
      try {
        const body = await api.get<{ customer: any; leads: any[] }>(
          `/customers/by-phone?phone=${encodeURIComponent(phone)}`,
        );
        if (body.customer) {
          setDupWarning({ customer: body.customer, leads: body.leads });
        } else {
          setDupWarning(null);
          setMergeCustomerId(null);
        }
      } catch {
        /* ignore — server may 400 on bad phone */
      } finally {
        setChecking(false);
      }
    }, 400);
    return () => clearTimeout(timer);
  }, [phone]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      const res = await create.mutateAsync({
        phone,
        fullName,
        area: area || null,
        sourceId,
        priority,
        assignToSaleId: assignToSaleId || null,
        mergeIntoCustomerId: mergeCustomerId,
      });
      if (res.duplicateWarning && !mergeCustomerId) {
        // server returned warning; show modal decision
        setDupWarning({ customer: { id: res.duplicateWarning.customerId, phone }, leads: res.duplicateWarning.previousLeads });
        setMergeCustomerId(res.duplicateWarning.customerId);
        setError('Lead đã được tạo & gộp vào khách cũ. Kiểm tra lịch sử bên dưới hoặc đóng dialog.');
        return;
      }
      setOpen(false);
      // reset form
      setPhone('');
      setFullName('');
      setArea('');
      setAssignToSaleId('');
      setDupWarning(null);
      setMergeCustomerId(null);
    } catch (err) {
      if (err instanceof ApiError) setError(err.message);
      else setError('Lỗi không xác định');
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>+ Thêm lead</Button>
      </DialogTrigger>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Thêm lead mới</DialogTitle>
        </DialogHeader>
        <form onSubmit={onSubmit} className="space-y-3">
          <div>
            <Label htmlFor="phone">SDT *</Label>
            <Input id="phone" value={phone} onChange={(e) => setPhone(e.target.value)} required />
            {checking && <p className="text-xs text-muted-foreground">Đang kiểm tra trùng…</p>}
            {dupWarning && (
              <div className="mt-2 rounded-md border border-yellow-300 bg-yellow-50 p-2 text-xs text-yellow-900">
                ⚠️ SDT này đã có {dupWarning.leads.length} lead trước đó.
              </div>
            )}
          </div>
          <div>
            <Label htmlFor="fullName">Họ tên *</Label>
            <Input
              id="fullName"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              required
            />
          </div>
          <div>
            <Label htmlFor="area">Khu vực</Label>
            <Input id="area" value={area} onChange={(e) => setArea(e.target.value)} />
          </div>
          <div>
            <Label htmlFor="source">Nguồn</Label>
            <select
              id="source"
              className="w-full rounded-md border px-3 py-2 text-sm"
              value={sourceId}
              onChange={(e) => setSourceId(e.target.value)}
            >
              {sources.data?.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <Label htmlFor="priority">Ưu tiên</Label>
            <select
              id="priority"
              className="w-full rounded-md border px-3 py-2 text-sm"
              value={priority}
              onChange={(e) => setPriority(e.target.value as any)}
            >
              <option value="hot">🔴 Nóng</option>
              <option value="warm">🟡 Ấm</option>
              <option value="cold">🔵 Lạnh</option>
            </select>
          </div>
          <div>
            <Label htmlFor="sale">Sale phụ trách</Label>
            <select
              id="sale"
              className="w-full rounded-md border px-3 py-2 text-sm"
              value={assignToSaleId}
              onChange={(e) => setAssignToSaleId(e.target.value)}
            >
              <option value="">— Chưa gán —</option>
              {[...(sales.data?.sales ?? [])]
                .sort((a, b) => a.activeLeadCount - b.activeLeadCount)
                .map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.displayName} (đang chăm {s.activeLeadCount})
                  </option>
                ))}
            </select>
          </div>
          {error && <p className="text-sm text-destructive">{error}</p>}
          <Button type="submit" className="w-full" disabled={create.isPending}>
            {create.isPending ? 'Đang tạo…' : 'Tạo lead'}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
```

### Task 9.6: LeadDetailDrawer (right-hand sheet)

**Files:**
- Create: `apps/web/src/components/leads/LeadDetailDrawer.tsx`

- [ ] **Step 1:**

```tsx
import { useLeadDetail, useAcceptLead } from '@/hooks/useLeads';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { STATUS_LABELS, STATUS_COLORS, PRIORITY_EMOJI, PRIORITY_LABEL } from './status';
import { cn } from '@/lib/utils';
import { ActivityTimeline } from './ActivityTimeline';
import { StatusChangePopover } from './StatusChangePopover';
import { ClosePurchaseDialog } from './ClosePurchaseDialog';
import { AddNoteDialog } from './AddNoteDialog';
import { useAuth } from '@/hooks/useAuth';

interface Props {
  leadId: string | null;
  onClose: () => void;
}

export function LeadDetailDrawer({ leadId, onClose }: Props) {
  const { data, isLoading } = useLeadDetail(leadId);
  const { user } = useAuth();
  const accept = useAcceptLead(leadId ?? '');

  const open = !!leadId;
  const canUpdate =
    user?.role === 'super_admin' ||
    (user?.role === 'admin' && user.branchId === data?.lead?.branchId) ||
    (user?.role === 'sale' && user.id === data?.lead?.assignedSaleId);

  return (
    <Sheet open={open} onOpenChange={(v) => !v && onClose()}>
      <SheetContent className="w-full max-w-lg overflow-y-auto">
        <SheetHeader>
          <SheetTitle>Chi tiết Lead</SheetTitle>
        </SheetHeader>
        {isLoading && <div className="p-4 text-muted-foreground">Đang tải…</div>}
        {data && (
          <div className="space-y-4 py-4">
            <div>
              <h2 className="text-lg font-semibold">
                {PRIORITY_EMOJI[data.lead.priority]} {data.customer?.fullName ?? '—'}
              </h2>
              <p className="font-mono text-sm text-muted-foreground">{data.customer?.phone}</p>
              <p className="text-sm text-muted-foreground">
                {data.customer?.area ?? ''} · Ưu tiên {PRIORITY_LABEL[data.lead.priority]}
              </p>
              <div className="mt-2">
                <Badge className={cn(STATUS_COLORS[data.lead.status])}>
                  {STATUS_LABELS[data.lead.status]}
                </Badge>
              </div>
            </div>

            {data.lead.status === 'uncontacted' && canUpdate && (
              <Button onClick={() => accept.mutate()} disabled={accept.isPending} className="w-full">
                ✅ Tiếp nhận
              </Button>
            )}

            {canUpdate && data.lead.status !== 'uncontacted' && data.lead.status !== 'purchased' && data.lead.status !== 'lost' && (
              <div className="flex flex-wrap gap-2">
                <StatusChangePopover leadId={data.lead.id} currentStatus={data.lead.status} />
                <AddNoteDialog leadId={data.lead.id} type="sale" />
                <ClosePurchaseDialog leadId={data.lead.id} />
              </div>
            )}

            {data.lead.saleNote && (
              <div>
                <div className="text-sm font-medium">Ghi chú Sale</div>
                <p className="rounded-md bg-muted p-2 text-sm whitespace-pre-wrap">{data.lead.saleNote}</p>
              </div>
            )}
            {data.lead.adminNote && (
              <div>
                <div className="text-sm font-medium">Ghi chú Admin</div>
                <p className="rounded-md bg-muted p-2 text-sm whitespace-pre-wrap">{data.lead.adminNote}</p>
              </div>
            )}

            <ActivityTimeline activities={data.activities ?? []} />
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}
```

### Task 9.7: StatusChangePopover

**Files:**
- Create: `apps/web/src/components/leads/StatusChangePopover.tsx`

- [ ] **Step 1:**

```tsx
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { useChangeStatus } from '@/hooks/useLeads';
import { SELECTABLE_STATUSES, STATUS_LABELS } from './status';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';

export function StatusChangePopover({
  leadId,
  currentStatus,
}: {
  leadId: string;
  currentStatus: string;
}) {
  const [open, setOpen] = useState(false);
  const [target, setTarget] = useState('');
  const [note, setNote] = useState('');
  const mut = useChangeStatus(leadId);

  async function submit() {
    if (!target) return;
    await mut.mutateAsync({ status: target, note: note || null });
    setOpen(false);
    setTarget('');
    setNote('');
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline">Đổi trạng thái</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Đổi trạng thái</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <select
            className="w-full rounded-md border px-3 py-2 text-sm"
            value={target}
            onChange={(e) => setTarget(e.target.value)}
          >
            <option value="">— Chọn trạng thái mới —</option>
            {SELECTABLE_STATUSES.filter((s) => s !== currentStatus).map((s) => (
              <option key={s} value={s}>
                {STATUS_LABELS[s]}
              </option>
            ))}
          </select>
          <textarea
            className="w-full rounded-md border px-3 py-2 text-sm"
            placeholder="Ghi chú (tùy chọn)"
            rows={3}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
          <Button onClick={submit} disabled={!target || mut.isPending} className="w-full">
            {mut.isPending ? 'Đang lưu…' : 'Cập nhật'}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
```

### Task 9.8: ClosePurchaseDialog

**Files:**
- Create: `apps/web/src/components/leads/ClosePurchaseDialog.tsx`

- [ ] **Step 1:**

```tsx
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { useClosePurchase } from '@/hooks/useLeads';
import { useVehicleModels } from '@/hooks/useVehicleModels';

export function ClosePurchaseDialog({ leadId }: { leadId: string }) {
  const [open, setOpen] = useState(false);
  const [vehicleModelId, setVehicleModelId] = useState('');
  const [color, setColor] = useState('');
  const [salePrice, setSalePrice] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'cash' | 'installment'>('cash');
  const [invoice, setInvoice] = useState('');
  const vehicles = useVehicleModels();
  const mut = useClosePurchase(leadId);

  async function submit() {
    await mut.mutateAsync({
      vehicleModelId,
      color,
      salePrice: Number(salePrice.replace(/\D/g, '')),
      paymentMethod,
      invoiceNumber: invoice || null,
    });
    setOpen(false);
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>✅ Chốt xe</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Chốt xe</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <div>
            <Label>Dòng xe</Label>
            <select
              className="w-full rounded-md border px-3 py-2 text-sm"
              value={vehicleModelId}
              onChange={(e) => setVehicleModelId(e.target.value)}
            >
              <option value="">— Chọn xe —</option>
              {vehicles.data?.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <Label>Màu</Label>
            <Input value={color} onChange={(e) => setColor(e.target.value)} />
          </div>
          <div>
            <Label>Giá bán (VND)</Label>
            <Input
              value={salePrice}
              onChange={(e) => setSalePrice(e.target.value)}
              placeholder="32500000"
            />
          </div>
          <div>
            <Label>Hình thức</Label>
            <select
              className="w-full rounded-md border px-3 py-2 text-sm"
              value={paymentMethod}
              onChange={(e) => setPaymentMethod(e.target.value as any)}
            >
              <option value="cash">Tiền mặt</option>
              <option value="installment">Trả góp</option>
            </select>
          </div>
          <div>
            <Label>Số hóa đơn (tùy chọn)</Label>
            <Input value={invoice} onChange={(e) => setInvoice(e.target.value)} />
          </div>
          <Button onClick={submit} disabled={!vehicleModelId || !color || !salePrice || mut.isPending} className="w-full">
            {mut.isPending ? 'Đang lưu…' : 'Xác nhận chốt'}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
```

### Task 9.9: AddNoteDialog

**Files:**
- Create: `apps/web/src/components/leads/AddNoteDialog.tsx`

- [ ] **Step 1:**

```tsx
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { useAddNote } from '@/hooks/useLeads';

export function AddNoteDialog({ leadId, type }: { leadId: string; type: 'sale' | 'admin' }) {
  const [open, setOpen] = useState(false);
  const [content, setContent] = useState('');
  const mut = useAddNote(leadId);

  async function submit() {
    await mut.mutateAsync({ content, type });
    setContent('');
    setOpen(false);
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline">+ Ghi chú</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Thêm ghi chú</DialogTitle>
        </DialogHeader>
        <textarea
          className="w-full rounded-md border px-3 py-2 text-sm"
          rows={5}
          value={content}
          onChange={(e) => setContent(e.target.value)}
          placeholder="Nội dung…"
        />
        <Button onClick={submit} disabled={!content || mut.isPending} className="w-full">
          {mut.isPending ? 'Đang lưu…' : 'Lưu'}
        </Button>
      </DialogContent>
    </Dialog>
  );
}
```

### Task 9.10: ActivityTimeline

**Files:**
- Create: `apps/web/src/components/leads/ActivityTimeline.tsx`

- [ ] **Step 1:**

```tsx
interface Activity {
  id: string;
  userDisplayName: string | null;
  type: string;
  content: string | null;
  createdAt: number;
}

const TYPE_LABELS: Record<string, string> = {
  created: 'tạo lead',
  assigned: 'gán Sale',
  reassigned: 'chuyển Sale',
  accepted: 'tiếp nhận',
  status_changed: 'đổi trạng thái',
  sale_note_added: 'ghi chú Sale',
  admin_note_added: 'ghi chú Admin',
  priority_changed: 'đổi ưu tiên',
  merged: 'gộp lead',
};

export function ActivityTimeline({ activities }: { activities: Activity[] }) {
  return (
    <div>
      <div className="mb-2 text-sm font-medium">Lịch sử</div>
      <ol className="space-y-1 text-sm">
        {activities.map((a) => (
          <li key={a.id} className="flex items-baseline gap-2">
            <span className="text-xs text-muted-foreground">
              {new Date(a.createdAt).toLocaleString('vi-VN')}
            </span>
            <span>
              <strong>{a.userDisplayName ?? 'Hệ thống'}</strong>: {TYPE_LABELS[a.type] ?? a.type}
              {a.content && <span className="text-muted-foreground"> — {a.content}</span>}
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}
```

### Task 9.11: LeadsPage composition

**Files:**
- Create: `apps/web/src/pages/LeadsPage.tsx`

- [ ] **Step 1:**

```tsx
import { useState } from 'react';
import { useLeadsList } from '@/hooks/useLeads';
import { LeadList } from '@/components/leads/LeadList';
import { LeadFilters } from '@/components/leads/LeadFilters';
import { CreateLeadDialog } from '@/components/leads/CreateLeadDialog';
import { LeadDetailDrawer } from '@/components/leads/LeadDetailDrawer';
import { useAuth } from '@/hooks/useAuth';

export function LeadsPage() {
  const { user } = useAuth();
  const [filters, setFilters] = useState<{ status?: string; priority?: string; q?: string }>({});
  const [openId, setOpenId] = useState<string | null>(null);
  const leads = useLeadsList({ ...filters, page: 1, pageSize: 50, sort: 'newest' });

  const canCreate = user && ['super_admin', 'admin', 'marketing'].includes(user.role);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold">Lead</h1>
        {canCreate && <CreateLeadDialog />}
      </div>
      <LeadFilters value={filters} onChange={setFilters} />
      {leads.isLoading && <p>Đang tải…</p>}
      {leads.isError && <p className="text-destructive">Lỗi tải danh sách.</p>}
      {leads.data && <LeadList items={leads.data.leads} onOpen={setOpenId} />}
      <LeadDetailDrawer leadId={openId} onClose={() => setOpenId(null)} />
    </div>
  );
}
```

### Task 9.12: Web lead pages typecheck

- [ ] **Step 1:**

Run: `pnpm --filter @crm/web typecheck`

Expected: no errors. Fix any import mismatches (e.g., missing shadcn components).

### Task 9.13: Commit web lead pages

- [ ] **Step 1:**

```bash
git add apps/web/src/hooks/ apps/web/src/components/leads/ apps/web/src/pages/LeadsPage.tsx
git commit -m "feat(web): leads management UI — list, filters, create, detail drawer, status/note/purchase"
```

---

## Phase 10 — End-to-end verification & finalize (tasks 10.1–10.10)

Goal: one Playwright e2e test walks the full happy path, all tests green, local dev servers work, tag the release.

### Task 10.1: Create e2e package

**Files:**
- Create: `e2e/package.json`
- Create: `e2e/playwright.config.ts`

- [ ] **Step 1: package.json**

```json
{
  "name": "@crm/e2e",
  "version": "0.1.0",
  "private": true,
  "type": "module",
  "scripts": {
    "test": "playwright test",
    "test:ui": "playwright test --ui",
    "install:browsers": "playwright install chromium"
  },
  "devDependencies": {
    "@playwright/test": "1.47.2"
  }
}
```

- [ ] **Step 2: playwright.config.ts**

```ts
import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests',
  timeout: 60_000,
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:5173',
    trace: 'on-first-retry',
  },
  webServer: [
    {
      command: 'pnpm --filter @crm/api dev',
      port: 8787,
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
    },
    {
      command: 'pnpm --filter @crm/web dev',
      port: 5173,
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
    },
  ],
});
```

- [ ] **Step 3: Install**

Run: `pnpm install`

Then: `pnpm --filter @crm/e2e install:browsers`

### Task 10.2: e2e happy path test

**Files:**
- Create: `e2e/tests/login-to-close-purchase.spec.ts`

- [ ] **Step 1:**

```ts
import { test, expect } from '@playwright/test';

/**
 * PRECONDITION: Local D1 has been migrated and seeded with `pnpm db:migrate:local && pnpm db:seed:local`
 * so that user `ceo`/`ChangeMe123` exists. For the full walkthrough, this test also depends on a
 * pre-existing Marketing and Sale user — add helpers below via API to create them on the fly.
 */

const CEO = 'ceo';
const CEO_PASS_INITIAL = 'ChangeMe123';
const CEO_PASS_NEW = 'NewCeoPass1';

test('full happy path: login → create users → create lead → accept → close purchase', async ({ page, request }) => {
  // 1. Log in as CEO (forced change password)
  await page.goto('/login');
  await page.getByLabel('Tên đăng nhập').fill(CEO);
  await page.getByLabel('Mật khẩu').fill(CEO_PASS_INITIAL);
  await page.getByRole('button', { name: /đăng nhập/i }).click();

  // Should be on change-password page
  await expect(page).toHaveURL(/change-password/);
  await page.getByLabel('Mật khẩu hiện tại').fill(CEO_PASS_INITIAL);
  await page.getByLabel('Mật khẩu mới').fill(CEO_PASS_NEW);
  await page.getByLabel('Xác nhận mật khẩu mới').fill(CEO_PASS_NEW);
  await page.getByRole('button', { name: /đổi mật khẩu/i }).click();

  await expect(page).toHaveURL('/');

  // 2. Create marketing + sale users via API using cookie from browser
  const cookies = await page.context().cookies();
  const authCookie = cookies.find((c) => c.name === 'auth')!;
  const cookieHeader = `auth=${authCookie.value}`;

  const mktRes = await request.post('http://localhost:8787/api/v1/users', {
    headers: { Cookie: cookieHeader, 'content-type': 'application/json' },
    data: {
      username: 'mkt.e2e',
      password: 'MktPass123',
      fullName: 'MKT E2E',
      displayName: 'MKT E2E',
      role: 'marketing',
      branchId: null,
    },
  });
  expect(mktRes.status()).toBe(201);

  const saleRes = await request.post('http://localhost:8787/api/v1/users', {
    headers: { Cookie: cookieHeader, 'content-type': 'application/json' },
    data: {
      username: 'sale.e2e',
      password: 'SalePass123',
      fullName: 'Sale E2E',
      displayName: 'Sale E2E - CS1',
      role: 'sale',
      branchId: 'cs1',
    },
  });
  expect(saleRes.status()).toBe(201);
  const saleBody = await saleRes.json();
  const saleId = saleBody.user.id;

  // 3. Log out, log in as MKT
  await page.getByRole('button', { name: /đăng xuất/i }).click();
  await expect(page).toHaveURL(/login/);
  await page.getByLabel('Tên đăng nhập').fill('mkt.e2e');
  await page.getByLabel('Mật khẩu').fill('MktPass123');
  await page.getByRole('button', { name: /đăng nhập/i }).click();
  // Forced change-password first time
  await expect(page).toHaveURL(/change-password/);
  await page.getByLabel('Mật khẩu hiện tại').fill('MktPass123');
  await page.getByLabel('Mật khẩu mới').fill('MktNew-123');
  await page.getByLabel('Xác nhận mật khẩu mới').fill('MktNew-123');
  await page.getByRole('button', { name: /đổi mật khẩu/i }).click();
  await expect(page).toHaveURL('/');

  // 4. Create a lead via the UI
  await page.getByRole('link', { name: /^Lead$/ }).click();
  await page.getByRole('button', { name: /\+ Thêm lead/ }).click();
  await page.getByLabel('SDT *').fill('0912345678');
  await page.getByLabel('Họ tên *').fill('Nguyễn Văn E2E');
  await page.getByLabel('Sale phụ trách').selectOption({ label: /Sale E2E/ });
  await page.getByRole('button', { name: /Tạo lead/ }).click();

  // Wait for the lead to appear in the table
  await expect(page.getByText('0912345678')).toBeVisible();

  // 5. Log out, log in as sale, accept + update status + close purchase
  await page.getByRole('button', { name: /đăng xuất/i }).click();
  await page.getByLabel('Tên đăng nhập').fill('sale.e2e');
  await page.getByLabel('Mật khẩu').fill('SalePass123');
  await page.getByRole('button', { name: /đăng nhập/i }).click();
  await page.getByLabel('Mật khẩu hiện tại').fill('SalePass123');
  await page.getByLabel('Mật khẩu mới').fill('SaleNew-123');
  await page.getByLabel('Xác nhận mật khẩu mới').fill('SaleNew-123');
  await page.getByRole('button', { name: /đổi mật khẩu/i }).click();

  await page.getByRole('link', { name: /^Lead$/ }).click();
  await page.getByText('0912345678').click();

  // Accept
  await page.getByRole('button', { name: /Tiếp nhận/ }).click();
  await expect(page.getByText(/Nhận thông tin/)).toBeVisible();

  // Change status to visited
  await page.getByRole('button', { name: /Đổi trạng thái/ }).click();
  await page.getByRole('combobox').selectOption('visited');
  await page.getByRole('button', { name: /Cập nhật/ }).click();
  await expect(page.getByText(/Đến cửa hàng/)).toBeVisible();

  // Close purchase
  await page.getByRole('button', { name: /Chốt xe/ }).click();
  await page.getByLabel('Dòng xe').selectOption('feliz-2025');
  await page.getByLabel('Màu').fill('Xanh');
  await page.getByLabel('Giá bán (VND)').fill('32500000');
  await page.getByRole('button', { name: /Xác nhận chốt/ }).click();

  await expect(page.getByText(/Đã mua/)).toBeVisible();
});
```

> **Note for implementer:** Selectors may need tuning once you see the actual rendered output. Running `pnpm --filter @crm/e2e test:ui` opens Playwright's UI for interactive selector authoring.

### Task 10.3: Add root dev script that boots both servers concurrently

**Files:**
- Modify: `package.json` (root)

- [ ] **Step 1:** The root `dev` script is already defined in Task 0.1. Verify it still reads:

```json
"dev": "pnpm --parallel --filter=@crm/api --filter=@crm/web dev"
```

If missing, add it.

### Task 10.4: Migrate local D1 + seed

- [ ] **Step 1:**

Run: `pnpm --filter @crm/api db:migrate:local`

Expected: applies migration files from `packages/db/src/migrations`.

- [ ] **Step 2:**

Run: `pnpm --filter @crm/api db:seed:local`

Expected: `✅ Seeded. Login: ceo / ChangeMe123`.

### Task 10.5: Manual smoke of dev environment

- [ ] **Step 1:** Open two terminals.
  - Terminal A: `pnpm dev` (starts both)
  - Terminal B: `curl http://localhost:8787/api/v1/health` → expect `{"ok":true,...}`

- [ ] **Step 2:** Open http://localhost:5173 in a browser, walk through: login → change password → leads → create lead → assign → (log out, log in as sale) → accept → close purchase. If anything breaks, fix before proceeding.

### Task 10.6: Run the e2e test against running dev servers

- [ ] **Step 1:** Stop any running dev servers (Playwright will start its own via webServer config).

- [ ] **Step 2: Reset local D1** so the CEO's password is back to the initial:

```bash
rm -rf apps/api/.wrangler
pnpm --filter @crm/api db:migrate:local
pnpm --filter @crm/api db:seed:local
```

- [ ] **Step 3:**

Run: `pnpm --filter @crm/e2e test`

Expected: 1 test passes.

- [ ] **Step 4:** If selectors fail, tune them and re-run until green.

### Task 10.7: Run all tests from the root

- [ ] **Step 1:**

Run: `pnpm test`

Expected: `@crm/shared`, `@crm/api`, `@crm/web` all green. (E2E is excluded from `pnpm -r test` via missing top-level `test` script in `e2e/package.json` unless explicitly invoked.)

- [ ] **Step 2: Typecheck everything**

Run: `pnpm typecheck`

Expected: no errors.

- [ ] **Step 3: Lint everything**

Run: `pnpm lint`

Expected: no errors. Fix any that appear.

- [ ] **Step 4: Format check**

Run: `pnpm format:check`

Expected: pass. If not: `pnpm format` then re-check.

### Task 10.8: Update README with verified commands

**Files:**
- Modify: `README.md`

- [ ] **Step 1: Append a "Verified workflow" section**

```markdown
## Verified workflow (as of sub-plan 1)

```bash
# 1. Install dependencies
nvm use
pnpm install

# 2. Generate Drizzle migrations (once; or when schema changes)
pnpm db:generate

# 3. Apply migrations to local D1 and seed minimal data
pnpm --filter @crm/api db:migrate:local
pnpm --filter @crm/api db:seed:local

# 4. Run both dev servers
pnpm dev
# → API  http://localhost:8787/api/v1/health
# → Web  http://localhost:5173

# 5. Log in with `ceo` / `ChangeMe123` — you'll be forced to change password on first login.

# 6. Test everything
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
```

### Task 10.9: Tag release

- [ ] **Step 1:**

```bash
git add README.md e2e/
git commit -m "docs: verified workflow + e2e happy path test"
git tag v0.1.0-subplan1
```

- [ ] **Step 2:** Confirm tag exists: `git tag -l`

### Task 10.10: Verify DoD checklist

Open the Definition of Done at the top of this plan and verify each item. Any red flag → fix + commit before declaring sub-plan 1 complete.

Expected state:
- [x] `pnpm dev` boots both servers
- [x] Migrations + seed applied
- [x] CEO login + forced change password works
- [x] CEO creates marketing/admin/sale via API
- [x] MKT creates a lead with duplicate warning
- [x] Sale accepts, updates, closes
- [x] RBAC enforced on API
- [x] `pnpm test` green
- [x] `pnpm --filter @crm/e2e test` green
- [x] Tagged `v0.1.0-subplan1`

---

## Running reference — where each piece lives

| Task topic | File |
|---|---|
| Status enum + priority | `packages/shared/src/enums.ts` |
| Phone normalization | `packages/shared/src/utils/phone.ts` |
| All Zod request/response schemas | `packages/shared/src/schemas/` |
| Drizzle tables | `packages/db/src/schema.ts` |
| Local dev seed | `packages/db/src/seeds/minimal.ts` + `apps/api/scripts/seed-local.ts` |
| Test fixture seed | `packages/db/src/seeds/test.ts` |
| Auth password + JWT | `apps/api/src/lib/password.ts` + `apps/api/src/lib/jwt.ts` |
| Auth middleware | `apps/api/src/middleware/requireAuth.ts` + `requireRole.ts` |
| Auth module | `apps/api/src/modules/auth/` |
| Users module | `apps/api/src/modules/users/` |
| Branches module | `apps/api/src/modules/branches/` |
| Customers module | `apps/api/src/modules/customers/` |
| Leads module (core) | `apps/api/src/modules/leads/` |
| Leads access guards | `apps/api/src/modules/leads/access.ts` |
| Integration tests | `apps/api/src/__tests__/integration/*.test.ts` |
| React router setup | `apps/web/src/router.tsx` |
| Auth context | `apps/web/src/contexts/AuthContext.tsx` |
| API client | `apps/web/src/lib/api.ts` |
| Lead hooks | `apps/web/src/hooks/useLeads.ts` |
| Lead UI components | `apps/web/src/components/leads/` |
| Login / change pw pages | `apps/web/src/pages/LoginPage.tsx` + `ChangePasswordPage.tsx` |
| Leads page | `apps/web/src/pages/LeadsPage.tsx` |
| E2E test | `e2e/tests/login-to-close-purchase.spec.ts` |

---

## Notes for sub-plans 2–4 (for the engineer planning next)

Things to keep in mind when planning the next sub-plans so that sub-plan 1's work is not thrown away:

1. **Events are stubbed** in `apps/api/src/modules/leads/events.ts`. Sub-plan 2 just fills them in — no service signatures change.
2. **`notification_log` and `system_settings` tables already exist** — sub-plan 2 does not need a migration.
3. **`scheduled` handler is not exported** from `apps/api/src/index.ts`. Sub-plan 2 adds it and adds `[triggers] crons = [...]` to `wrangler.toml`.
4. **Reports use the same `last_status_at` column** for stale detection; sub-plan 3 adds new API routes but consumes existing data.
5. **`lead-sources` and `vehicle-models` are hard-coded in hooks**; sub-plan 4 replaces those with real API calls + admin CRUD pages.
6. **Telegram bind (`POST /auth/bind-telegram`) is declared in spec but deferred** to sub-plan 2 — add both the endpoint and the UI there.
7. **Historical data import is one-off** and should land in sub-plan 4 as the last step before cutover.

