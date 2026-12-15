# CR-0007: Organisation profile, departments and locations

| Field        | Value                         |
| ------------ | ----------------------------- |
| Date         | 2026-12-15                    |
| Type         | Feature                       |
| Phase        | Phase 5 – Platform foundation |
| User stories | US-103, US-104                |
| Status       | Done                          |

## 1. Summary

Organisation administrators can edit their organisation's profile (name, legal name, industry, country, time zone) and manage departments (nested) and locations. A new "Organisation" area has Profile, Departments and Locations tabs. Every change is audited with before and after values and shown as history on the record. People with read-only access see the same pages without edit controls.

## 2. Reason

Employees, assets, access requests and reports all need the real organisation structure (master plan Phase 5, US-103/US-104). The tables existed since CR-0001 but could only be filled by the seed.

## 3. Scope

- **In scope:** profile editing; department create, edit, nest, move, remove; location create, edit, remove; history; navigation entry; country and time-zone lists.
- **Out of scope:** several organisations per tenant (the first organisation is used), nested locations, department heads/managers, linking people or assets to departments and locations (those modules do not exist yet), bulk import.

## 4. Changes made

| Area                           | Change                                                                                                                                                                                                                                                                                                                                                                                                                   |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Database                       | No schema change: `Organisation`, `Department` and `Location` already had the needed columns and unique keys.                                                                                                                                                                                                                                                                                                            |
| Backend / API                  | New `organisation/service.ts`: profile read and update; department list (tree order), read, create, update, delete; location list, read, create, update, delete. Each change runs in a transaction that locks the tenant row, checks names case-insensitively, checks for loops and writes the audit event. New `organisation/reference.ts`: ISO 3166-1 country list and IANA time zones from the runtime's `Intl` data. |
| UI                             | `/app/organisation` (profile), `/app/organisation/departments` (+ `new`, `[id]`), `/app/organisation/locations` (+ `new`, `[id]`); "Organisation" in the header for anyone with `organisation:read`; shared `TextField` / `SelectField` components.                                                                                                                                                                      |
| Configuration / infrastructure | None. No new dependencies.                                                                                                                                                                                                                                                                                                                                                                                               |
| Documentation                  | US-103 and US-104 refined and marked Done; authentication/permissions design (audit events); README; CHANGELOG.                                                                                                                                                                                                                                                                                                          |

## 5. Acceptance criteria and verification

| Story  | Criterion                                                        | How verified                                                                                     | Result |
| ------ | ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ | ------ |
| US-103 | 1 View with `organisation:read`, edit with `organisation:manage` | Code review: every page and action calls `requireTenantPermission`; browser as administrator     | Pass   |
| US-103 | 2 Validated and audited with before/after                        | Integration test; browser (history "Time zone: UTC → …")                                         | Pass   |
| US-103 | 3 Country and time zone from lists                               | Unit tests (249 countries, current zone names); integration test rejects `XX` and `Mars/Olympus` | Pass   |
| US-103 | 4 No-change save records nothing; history shown                  | Integration test; browser                                                                        | Pass   |
| US-104 | 1 Unique names (any case); nesting; tree list                    | Integration tests; browser ("operations" rejected, IT → Service Desk shown as a tree)            | Pass   |
| US-104 | 2 No department can be its own ancestor                          | Integration tests (self and grandchild refused); browser ("Part of" omits IT and its subtree)    | Pass   |
| US-104 | 3 Removal blocked while sub-departments exist                    | Integration test; browser (message shown, removal after the child was gone)                      | Pass   |
| US-104 | 4 Locations with address and ISO country                         | Integration test; browser (add, edit, duplicate refused, remove)                                 | Pass   |
| US-104 | 5 All changes audited and shown; tenant isolation                | Integration tests (other tenant's records give "not found"); browser history                     | Pass   |

Checks: format, lint, typecheck, 78 tests (9 files), production build. Browser test data was removed and the demo profile restored afterwards.

Not tested in the browser: the read-only view (a user with `organisation:read` but not `organisation:manage`). It uses the same permission helpers as the People pages, which were tested that way in CR-0005.

## 6. Security review

- **Permissions:** pages need `organisation:read`; every server action re-checks `organisation:manage`. Missing permission gives "not found" and an `auth.permission_denied` audit event.
- **Tenant isolation:** every query filters by the caller's tenant; records from another tenant, or a parent department from another tenant, are treated as not found.
- **Integrity:** changes are serialised per tenant (`SELECT … FOR UPDATE` on the tenant row), so two administrators cannot create a department loop or duplicate name at the same moment. The database unique keys are a second guard.
- **Input:** all fields are trimmed and length-limited (Zod); country codes and time zones must be on the lists.
- **Audit:** `organisation.updated`, `department.created|updated|deleted`, `location.created|updated|deleted`, with only the changed fields as before/after. Removed records keep their history in the audit log.

## 7. Database migration

None.

## 8. Rollback

Revert the commit. Data entered through the new screens stays in the existing tables and remains valid.

## 9. Follow-ups

- When employees and assets exist, block removing a department or location that they still use (US-104 criterion 3).
- Department head / manager and nested locations, if the employee and asset modules need them.
