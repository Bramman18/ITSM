# CR-0008: Audit log viewer

| Field        | Value                         |
| ------------ | ----------------------------- |
| Date         | 2026-12-15                    |
| Type         | Feature                       |
| Phase        | Phase 5 – Platform foundation |
| User stories | US-115                        |
| Status       | Done                          |

## 1. Summary

People with `audit:read` (Organisation Administrator, Security Analyst, Auditor) get an "Audit log" page listing everything recorded for their organisation. It shows who did what, when, to which record and what changed, with filters for dates, person, action and record type, and 50 entries per page.

## 2. Reason

Every change since CR-0003 writes an audit event, but until now only developers could read them, straight from the database. Auditors and administrators need to investigate activity themselves (US-115, master plan Phase 5 "audit logging").

## 3. Scope

- **In scope:** read-only audit log page, filters, paging, readable descriptions, per-record history links, navigation entry. A small header fix so the navigation fits on narrow screens.
- **Out of scope:** export to CSV or PDF, free-text search inside details, platform-wide events (those without a tenant, e.g. password-reset requests and super-administrator set-up), and database-level protection against changing audit rows (see follow-ups).

## 4. Changes made

| Area                           | Change                                                                                                                                                                                                                                                                                                                                                     |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Database                       | No schema change. Searches use the existing `(tenantId, createdAt)` index.                                                                                                                                                                                                                                                                                 |
| Backend / API                  | New `audit/query.ts`: `searchAuditEvents` (tenant-scoped filters, newest first, 50 per page, at most 200 pages) and `auditFilterOptions` (actions, record types and people that actually appear in the tenant's log).                                                                                                                                      |
| UI                             | New `/app/audit` page with a GET filter form, so filters live in the address. `describe.ts` gives actions readable names and turns stored details into lines like "timezone: UTC → Asia/Kolkata". "Audit log" in the header for `audit:read`. The header navigation no longer wraps: it scrolls sideways on narrow screens and Sign out stays on one line. |
| Configuration / infrastructure | None. No new dependencies.                                                                                                                                                                                                                                                                                                                                 |
| Documentation                  | US-115 refined and marked Done; README; CHANGELOG.                                                                                                                                                                                                                                                                                                         |

## 5. Acceptance criteria and verification

| Story  | Criterion                            | How verified                                                                                                                                                                  | Result |
| ------ | ------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| US-115 | 1 Only `audit:read`, own tenant only | Integration test (other tenant's events never listed); browser: a Manager-only user got "not found", no menu link, and `auth.permission_denied` `["audit:read"]` was recorded | Pass   |
| US-115 | 2 Paging and filters                 | Integration tests (day boundaries, person, System, exact action, whole area, record, paging, page cap); browser (filter form, record History link)                            | Pass   |
| US-115 | 3 No editing or deleting             | Code review: the page and service only read; no action or route writes or deletes audit events                                                                                | Pass   |
| US-115 | 4 Readable entries                   | Unit tests for descriptions and links; browser ("costCentre: — → CC-100", Open link to the department)                                                                        | Pass   |

Checks: format, lint, typecheck, 91 tests (11 files), production build.

The browser test with the Manager-only user also covered the read-only organisation view that CR-0007 left untested: the department page showed details and history with no forms. The temporary user, its audit rows and the test change were removed afterwards.

## 6. Security review

- **Access:** the page calls `requireTenantPermission("audit:read")`; without it the user gets "not found" and the attempt is audited.
- **Tenant isolation:** every query filters on the caller's tenant id, including the filter lists, so people and actions from other tenants are never shown.
- **Input:** query-string values are checked against strict patterns (dates, ids, action names); anything else is ignored, not passed to the database. Page numbers are capped to avoid very expensive deep paging.
- **Data shown:** entries can include email addresses, IP addresses and browser details of people in the organisation. That is intended for auditors, and why the page needs `audit:read`.
- **Read-only:** the application has no code path that changes or deletes audit events.

## 7. Database migration

None.

## 8. Rollback

Revert the commit. Nothing is stored by this change.

## 9. Follow-ups

- Database-level immutability for `AuditEvent` (a trigger or a restricted database role), together with tenant isolation hardening (US-114).
- Export of a filtered search to CSV for external auditors.
- A platform-level audit view for the super administrator, covering events without a tenant.
