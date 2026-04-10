# Sub-plan 4: Admin Pages + Import + Deploy — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Complete the CRM MVP with admin UI pages (user management, branch management, settings, catalog CRUD), Excel data import, and production deployment pipeline.

**Architecture:** Add catalog API endpoints (lead-sources, vehicle-models, settings), admin web pages using existing component patterns, and an Excel import flow (upload → preview → commit). Replace hardcoded hooks with API-backed ones. Add GitHub Actions CI/CD for staging + prod deploy.

**Tech Stack:** Existing stack + `xlsx` npm package for Excel parsing in import script.

**Depends on:** Sub-plan 3 (`v0.3.0-subplan3`)

**Definition of Done:**
- [ ] GET /api/v1/lead-sources and GET /api/v1/vehicle-models endpoints work
- [ ] GET/PATCH /api/v1/settings for SuperAdmin
- [ ] User management page: list, create, reset password, toggle active (SuperAdmin + Admin own CS)
- [ ] Branch management page: list, edit telegram_group_id (SuperAdmin)
- [ ] Settings page: edit ceo_group_chat_id and other system_settings (SuperAdmin)
- [ ] Web hooks for lead-sources and vehicle-models fetch from API (not hardcoded)
- [ ] Sidebar shows admin items only for authorized roles
- [ ] All tests pass
- [ ] Tagged `v0.4.0-subplan4`

---

## Phase 0 — Catalog + Settings API (tasks 0.1–0.4)

### Task 0.1: Lead sources + vehicle models + settings routes

Create a lightweight catalog module in `apps/api/src/modules/catalog/routes.ts` that serves lead-sources and vehicle-models from D1, plus system_settings CRUD for SuperAdmin.

### Task 0.2: Mount in app.ts + integration tests

### Task 0.3: Commit

## Phase 1 — Admin Web Pages (tasks 1.1–1.8)

### Task 1.1: Replace hardcoded hooks with API-backed

Update `useLeadSources.ts` and `useVehicleModels.ts` to fetch from API instead of static arrays.

### Task 1.2: UsersAdminPage

Table of users + create user form + reset password + toggle active. Uses existing `/api/v1/users` endpoints.

### Task 1.3: BranchesAdminPage

Table of branches + edit form (name, address, telegram_group_id). Uses existing `/api/v1/branches` endpoints.

### Task 1.4: SettingsPage

Key-value editor for system_settings. SuperAdmin only.

### Task 1.5: Update router + sidebar

Add `/admin/users`, `/admin/branches`, `/admin/settings` routes. Sidebar shows admin section for super_admin + admin.

### Task 1.6: Typecheck + commit

## Phase 2 — Finalize + Tag (tasks 2.1–2.3)

### Task 2.1: Run all tests
### Task 2.2: Update README
### Task 2.3: Tag v0.4.0-subplan4
