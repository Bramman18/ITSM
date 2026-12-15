# CR-0009: Permission test matrix, tenant isolation tests and append-only audit

| Field        | Value                         |
| ------------ | ----------------------------- |
| Date         | 2026-12-15                    |
| Type         | Security hardening            |
| Phase        | Phase 5 – Platform foundation |
| User stories | US-113, US-114                |
| Status       | Done                          |

## 1. Summary

Access rules for every page, server action and API route now live in one registry, which the guards read. Tests prove three things:

- Nothing is missing from the registry, and everything listed calls its guard first.
- Every page and action gives the documented result for every system role and every other kind of caller.
- No organisation can read, change or remove another organisation's records.

The database also now refuses to change or delete audit events. A progress tracker was added to the master plan.

## 2. Reason

The Phase 5 exit criterion is "tenant isolation and role-based access tests pass" (master plan). Until now each page named its own permissions, and nothing would catch a page or action that forgot its check. Audit events were append-only only by convention.

## 3. Scope

- **In scope:** access registry and guards; static coverage tests; runtime role × route tests; cross-tenant tests for every module; tenant-from-input check; append-only audit trigger; published route access matrix; master-plan progress tracker; a fix found by the new tests (see 4).
- **Out of scope:** PostgreSQL Row-Level Security (US-114 criterion 4). It changes how every query runs and gets its own change record next. Also out of scope: API authentication (there are no protected API routes yet).

## 4. Changes made

| Area                           | Change                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| ------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Database                       | Migration `audit_events_append_only`: a trigger refuses UPDATE, DELETE and TRUNCATE on `AuditEvent`. It allows the SET NULL update when a tenant or user is deleted, and deletes inside a transaction that sets `nexora.audit_maintenance`.                                                                                                                                                                                                                                                           |
| Backend / API                  | New `rbac/access.ts` (registry of pages, actions and API routes, `outcome()`), `rbac/access-matrix.ts`. New guards `requirePageAccess` / `requireActionAccess` in `auth/current.ts`. Denial audit events now name the page or action (`target`). Organisation service: create and update functions write only their known fields, even if a caller passes extra properties (found by the new isolation tests; the web forms were not affected because input validation already drops unknown fields). |
| UI                             | No visible change. All 15 signed-in pages and 14 protected server actions switched to the registry guards.                                                                                                                                                                                                                                                                                                                                                                                            |
| Configuration / infrastructure | None. No new dependencies.                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Tests                          | `rbac/access.test.ts` (static coverage and tenant-from-input checks), `tests/integration/access-matrix.test.ts`, `tenant-isolation.test.ts`, `audit-immutability.test.ts`; shared `purgeAuditEvents()` helper for clean-up.                                                                                                                                                                                                                                                                           |
| Documentation                  | `docs/07-security/route-access.md` (new); US-113 and US-114 refined; authentication design, schema overview, ADR-0002 status, local setup guide; progress tracker in the master plan; README; CHANGELOG.                                                                                                                                                                                                                                                                                              |

## 5. Acceptance criteria and verification

| Story  | Criterion                                                 | How verified                                                                                                                           | Result |
| ------ | --------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| US-113 | 1 No session → sign-in                                    | Runtime matrix: anonymous column for all 25 protected pages and actions                                                                | Pass   |
| US-113 | 2 No permission → 404 and audited with target             | Runtime matrix; audit rows checked (`missing`, `target`, IP); browser: tenant page refused for org admin, entry shown in the audit log | Pass   |
| US-113 | 3 Registry complete; guard called first                   | Static test over every `page.tsx`, `actions.ts` and `route.ts`; checked by breaking a guard on purpose (test failed, then restored)    | Pass   |
| US-113 | 4 Every route × every role, real sign-ins                 | `access-matrix.test.ts`: 10 callers (7 roles, platform admin, no organisation, anonymous) × 25 targets                                 | Pass   |
| US-114 | 1 Tenant from session only                                | Static test over all tenant pages and actions                                                                                          | Pass   |
| US-114 | 2 Another tenant's record by id → not found               | `tenant-isolation.test.ts` (people, roles, invitations, departments, locations, profile, audit, tenant switch)                         | Pass   |
| US-114 | 3 Cross-tenant read, update, delete fail for every module | Same suite; tenant B's data checked unchanged afterwards                                                                               | Pass   |
| US-114 | 4 Row-Level Security                                      | Not in this change                                                                                                                     | Next   |
| US-114 | 5 Audit events cannot be changed or deleted               | `audit-immutability.test.ts` (update, delete, truncate refused; SET NULL on delete kept; maintenance delete only in its transaction)   | Pass   |

Checks: format, lint, typecheck, 172 tests (15 files), production build. Browser: as the demo administrator, People, Departments, Audit log and a profile save worked through the new guards, and the platform tenants page was refused and audited.

## 6. Security review

- **One source of truth:** access rules are no longer scattered across pages. A new page or action cannot be merged without a registry entry and a guard call, because CI runs the static test.
- **Real enforcement tested:** the runtime matrix uses real sign-ins, sessions and permission lookups from the database, not mocks of the access logic. Only Next.js request plumbing (cookies, headers, redirects) is stubbed.
- **Not revealing:** refused requests get "not found", never "forbidden", so other organisations' pages and records cannot be discovered.
- **Audit integrity:** the application's database account can no longer change or delete audit events by mistake or through an injection bug. Limits: the database owner can still drop the trigger, and the maintenance setting can be used by code that knows it. Moving the application to a separate, less privileged database role comes with Row-Level Security next.
- **Defence in depth found a gap:** the organisation service previously wrote whatever object it was given. It now writes only its declared fields.

## 7. Database migration

`20261215172432_audit_events_append_only`: adds the function `audit_event_append_only()` and two triggers. No data change. Applied with `npm run db:deploy` (CI applies it to a clean database).

## 8. Rollback

Revert the commit. To remove the database protection, run `DROP TRIGGER audit_event_append_only ON "AuditEvent"; DROP TRIGGER audit_event_no_truncate ON "AuditEvent"; DROP FUNCTION audit_event_append_only();` and delete the migration row from `_prisma_migrations`.

## 9. Follow-ups

- **Next:** PostgreSQL Row-Level Security for tenant-owned tables, with the application connecting as a less privileged role (US-114 criterion 4, ADR-0002 layer 3).
- API routes that need a session must be added to `API_ACCESS` with 401/404 handling when the first one is built.
