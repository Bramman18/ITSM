# Code structure

A guided tour of the code. Start here if you are new to Nexora.

## The idea in one paragraph

Nexora is a **modular monolith** ([ADR-0001](../decisions/0001-modular-monolith.md)): one Next.js application, split inside into business modules. Every request follows the same path. **Screens** (`src/app`) check who you are and what you may do, then call a **module** (`src/modules`) that holds the business rules. The module talks to the **database** (`prisma/`, PostgreSQL) through the helpers in `src/server`. The database itself also keeps every customer's (tenant's) data apart. Screens never write to the database directly, and modules know nothing about HTML.

```
Browser ──► src/app (page or server action)
              │  1. guard: requirePageAccess / requireActionAccess   (who? which organisation? which permission?)
              │  2. validate the form with Zod
              ▼
            src/modules/<area>/<module> (business rules, audit events)
              │  withTenant(tenantId, …)  ← Row-Level Security context
              ▼
            src/server/db.ts ──► PostgreSQL (prisma/schema.prisma)
```

## Top-level folders

| Folder               | What is in it                                                                                                |
| -------------------- | ------------------------------------------------------------------------------------------------------------ |
| `src/app/`           | Every screen and server action, arranged exactly like the web addresses. See below.                          |
| `src/modules/`       | Business logic, one folder per module. No HTML, no Next.js routing.                                          |
| `src/server/`        | Infrastructure shared by all modules: database clients, settings, email, request details.                    |
| `src/components/`    | Reusable UI pieces: buttons, alerts, form fields, the page frame, record details and change history.         |
| `src/generated/`     | Prisma's generated database client. Created by `npm install`; never edited or committed.                     |
| `prisma/`            | Database schema, migrations (every database change, in order) and the development seed.                      |
| `tests/integration/` | Tests that run real code against the real database. Unit tests sit next to the code they test (`*.test.ts`). |
| `scripts/`           | One-off command-line tools (`npm run platform:bootstrap`, `npm run db:app-user`).                            |
| `docs/`              | Everything written down: product, requirements, architecture, database, security, change records, decisions. |

## `src/app`: screens, arranged like the web addresses

Next.js turns folders into addresses: `src/app/app/people/page.tsx` is the page at `/app/people`. A folder in brackets is a part of the address that varies (`[userId]`). A folder in round brackets is only for grouping and does not appear in the address (`(auth)`).

| Folder               | Address                                                            | Who can open it                                |
| -------------------- | ------------------------------------------------------------------ | ---------------------------------------------- |
| `page.tsx`           | `/`                                                                | Anyone (landing page)                          |
| `(auth)/`            | `/sign-in`, `/set-password`, `/forgot-password`, `/reset-password` | Anyone: getting into an account                |
| `app/`               | `/app/...`                                                         | Signed-in people: the application itself       |
| `app/employees/`     | `/app/employees`                                                   | Employee records: list, add, edit              |
| `app/applications/`  | `/app/applications`                                                | Application catalogue and owners               |
| `app/people/`        | `/app/people`                                                      | People who can sign in, and their roles        |
| `app/organisation/`  | `/app/organisation`                                                | Organisation profile, departments, locations   |
| `app/audit/`         | `/app/audit`                                                       | Audit log                                      |
| `app/account/`       | `/app/account/sessions`                                            | Your own account (sessions)                    |
| `app/notifications/` | `/app/notifications`                                               | Your notifications in the current organisation |
| `app/platform/`      | `/app/platform/tenants`                                            | Platform super administrators only             |
| `api/`               | `/api/health`                                                      | Machine endpoints                              |

(The application lives under the address `/app`, so its folder is `src/app/app`: the first `app` is Next.js's folder for all routes, the second is the address.)

Inside a screen folder you will find these files:

| File         | Role                                                                                        |
| ------------ | ------------------------------------------------------------------------------------------- |
| `page.tsx`   | The page. Runs on the server; first line of real work is `requirePageAccess("<route>")`.    |
| `actions.ts` | Server actions (form submissions). Each starts with `requireActionAccess("<key>")`.         |
| `*-form.tsx` | Interactive forms that run in the browser (`"use client"`).                                 |
| `layout.tsx` | Frame shared by every page below it (the side menu for `/app`; its items are in `menu.ts`). |

**Who may open what** is not decided in the pages. It is listed in one place, `src/modules/platform/rbac/access.ts`, and published as a table in [route access](../07-security/route-access.md). A test fails if a page or action is missing from that list or forgets its guard.

## `src/modules`: business rules

Modules are grouped by area. `platform` is the foundation every other module builds on; `employees`, `applications`, `access-requests`, `access-reviews` and `checklists` (Phase 6) and `assets` (Phase 7) are the first business areas. Later phases add areas such as `service` next to them.

| Module                   | Responsibility                                                             | Main files                                                          |
| ------------------------ | -------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| `platform/auth`          | Passwords, sign-in, sessions, password links, the current user             | `service.ts`, `sessions.ts`, `current.ts`, `policy.ts`              |
| `platform/rbac`          | Permissions, system roles, the access registry                             | `catalogue.ts`, `access.ts`, `provision.ts`, `members.ts`           |
| `platform/tenants`       | Customer organisations (tenants) for platform administrators               | `service.ts`                                                        |
| `platform/features`      | Which features and options exist, and which a tenant has                   | `catalogue.ts`, `service.ts`                                        |
| `platform/users`         | People in an organisation: invitations, roles, suspension                  | `service.ts`, `access-email.ts`                                     |
| `platform/organisation`  | Organisation profile, departments, locations                               | `service.ts`, `reference.ts`                                        |
| `platform/audit`         | Writing and searching the audit trail                                      | `audit.ts`, `query.ts`                                              |
| `platform/notifications` | In-app notifications: `notify` for other modules, reading and marking read | `service.ts`                                                        |
| `platform/dates.ts`      | Helpers for calendar dates                                                 |                                                                     |
| `platform/import`        | Reading CSV files for imports                                              | `csv.ts`, `form.ts`, `places.ts`                                    |
| `employees`              | Employee records, reporting lines, status and exit                         | `service.ts`, `fields.ts`, `accounts.ts`, `import.ts`               |
| `applications`           | Application catalogue and owners                                           | `service.ts`                                                        |
| `access-requests`        | Access policies, requests, approvals, access given and removed             | `rules.ts`, `people.ts`, `service.ts`, `queries.ts`, `import.ts`    |
| `access-reviews`         | Periodic reviews: who still needs their access                             | `rules.ts`, `people.ts`, `service.ts`, `queries.ts`                 |
| `checklists`             | Tasks when people join, change job or leave                                | `rules.ts`, `people.ts`, `service.ts`, `templates.ts`, `queries.ts` |
| `assets`                 | Equipment: register, who has it, status, purchase and warranty             | `rules.ts`, `fields.ts`, `service.ts`, `queries.ts`, `import.ts`    |
| `licences`               | Software licences: seats, dates, who uses them, comparison with access     | `rules.ts`, `fields.ts`, `service.ts`, `queries.ts`                 |

Conventions every module follows:

- `service.ts` holds the operations. Each operation takes the tenant id and the acting person (`Actor`), and returns a typed result such as `{ ok: true } | { ok: false, error: "not_found" }` instead of throwing for expected problems.
- Files start with `import "server-only"`, so they can never be sent to a browser.
- Tenant data is read and written inside `withTenant(tenantId, tx => …)` (see [tenant isolation](../07-security/tenant-isolation.md)).
- Every change that matters writes an audit event, in the same transaction as the change.
- Pure rules without database access (for example `policy.ts`, `password-rules.ts`, `slug.ts`) live in their own files so they can be unit tested directly.

## `src/server`: shared infrastructure

| File              | What it does                                                                                           |
| ----------------- | ------------------------------------------------------------------------------------------------------ |
| `db.ts`           | Database clients: `db`, `withTenant(...)` and the cross-tenant `systemDb` (use is limited and tested). |
| `env.ts`          | Reads and checks settings from `.env`; the app refuses to start if one is missing or wrong.            |
| `email.ts`        | Sends email through Gmail SMTP (or prints it to the log when email is not set up).                     |
| `request-info.ts` | The caller's IP address and browser, for audit records.                                                |

## Tests

| Where                          | What                                                                                                                               |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------- |
| `src/**/*.test.ts`             | Unit tests next to the code: pure rules, the access registry, documentation in step with code.                                     |
| `tests/integration/*.test.ts`  | Real services against the real database: one file per feature, plus access matrix, tenant isolation and Row-Level Security suites. |
| `tests/integration/helpers.ts` | Shared fixtures and clean-up.                                                                                                      |

Run everything with `npm test`. CI runs the same on every push.

## Adding a feature: where things go

1. **User story** in `docs/02-requirements/user-stories/`.
2. **Database** (if needed): edit `prisma/schema.prisma`, run `npm run db:migrate -- --name <change>`. New tenant tables need a Row-Level Security policy in the migration (a test checks this).
3. **Business rules** in `src/modules/<area>/<module>/service.ts`, with an integration test in `tests/integration/`.
4. **Access**: add the page and actions to `src/modules/platform/rbac/access.ts`; regenerate the table in `docs/07-security/route-access.md`. For a new module, also add its feature and options to `src/modules/platform/features/catalogue.ts` and map its permissions there, so it can be switched per customer ([ADR-0005](../decisions/0005-feature-switches-per-tenant.md)).
5. **Screens** in `src/app/...`: `page.tsx` calls `requirePageAccess`, `actions.ts` calls `requireActionAccess` and validates input with Zod.
6. **Documents**: change record in `docs/changes/`, CHANGELOG, progress tracker in the master plan.
