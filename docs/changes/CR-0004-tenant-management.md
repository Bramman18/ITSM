# CR-0004: Tenant management for the platform super administrator

| Field        | Value                         |
| ------------ | ----------------------------- |
| Date         | 2026-12-15                    |
| Type         | Feature                       |
| Phase        | Phase 5 – Platform foundation |
| User stories | US-101, US-102                |
| Status       | Done                          |

## 1. Summary

The platform super administrator can now list customer tenants, create a new tenant with its first organisation and administrator, re-send the administrator's set-up link, and suspend or reactivate a tenant with a recorded reason. Screens are under `/app/platform/tenants`; only platform administrators can reach them.

## 2. Reason

Master plan Phase 5 ("tenant creation and management"). Without this, the only tenant is the development seed and new customers cannot be onboarded.

## 3. Scope

- **In scope:** tenant list, create, detail; first administrator invite (new or existing user); re-send set-up link; suspend and reactivate with reason; tenant history from the audit log; shared role set-up used by both tenant creation and the seed.
- **Out of scope:** customer plans and billing, closing or deleting tenants, editing a tenant's name or short code, adding more administrators (comes with user invitations, US-105), tenant-scoped web addresses.

## 4. Changes made

| Area                           | Change                                                                                                                                                                                                                                      |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Database                       | No schema change.                                                                                                                                                                                                                           |
| Backend / API                  | `src/modules/platform/tenants/service.ts` (create, list, detail, suspend, reactivate, re-send link); `slug.ts` (short-code rules); `rbac/provision.ts` (system roles, shared with the seed); `requirePlatformAdmin()` in `auth/current.ts`. |
| UI                             | `/app/platform/tenants` (list), `/new` (form with suggested short code), `/[id]` (details, administrators, suspend/reactivate, history); "Manage tenants" link on the home page for platform administrators.                                |
| Configuration / infrastructure | None. No new dependencies.                                                                                                                                                                                                                  |
| Documentation                  | US-101 and US-102 refined and marked Done; authentication design (platform admin check, new audit events); README status; CHANGELOG.                                                                                                        |

## 5. Acceptance criteria and verification

| Story  | Criterion                                                            | How verified                                  | Result |
| ------ | -------------------------------------------------------------------- | --------------------------------------------- | ------ |
| US-101 | 1 Name, short code, organisation, admin name and email entered       | Browser: form, short code suggested from name | Pass   |
| US-101 | 2 Starts in TRIAL with all system roles                              | Integration test                              | Pass   |
| US-101 | 3 Admin holds Org Admin; new user gets link, existing keeps password | Integration tests (new and existing user)     | Pass   |
| US-101 | 4 Re-send set-up link only while no password                         | Integration test; browser shows button        | Pass   |
| US-101 | 5 Duplicate or reserved short code rejected                          | Integration + unit tests; browser duplicate   | Pass   |
| US-101 | 6 Non-platform-admins get "not found"                                | Browser as demo org admin: 404, no link shown | Pass   |
| US-101 | 7 Audited as platform event                                          | Integration test; browser history             | Pass   |
| US-101 | 8 List with status, members, created date                            | Integration test; browser                     | Pass   |
| US-102 | 1 Reason required                                                    | Server validation (min 5 chars); browser      | Pass   |
| US-102 | 2 Sessions end at once; no access while suspended                    | Integration test                              | Pass   |
| US-102 | 3 Data kept; reactivation restores access and previous status        | Integration test; browser (Suspended → Trial) | Pass   |
| US-102 | 4 Both actions audited with reason, shown in history                 | Integration test; browser history             | Pass   |

Checks: format, lint, typecheck, 48 tests (5 files), production build.

## 6. Security review

- **Authorisation:** every page and every server action calls `requirePlatformAdmin()`; others get 404 so the area's existence is not revealed. Server actions re-check rather than trusting the form.
- **Input validation:** Zod on all action inputs; tenant and user ids must be UUIDs; short codes checked against a strict pattern and reserved words.
- **Tenant isolation:** suspending revokes every session working in the tenant in the same transaction; `listAvailableTenants` already excludes suspended tenants, so a fresh sign-in cannot enter it.
- **Accounts:** an existing user added as administrator keeps their password; no new set-up link is issued for them, so a tenant creator cannot take over an existing account. The access email does not name the user's other tenants.
- **Audit:** `platform.tenant_created`, `platform.tenant_admin_invited`, `platform.tenant_suspended`, `platform.tenant_reactivated`, with actor and IP address.
- **Atomicity:** tenant, organisation, roles, user, membership and audit event are written in one transaction; email is sent after commit and its failure is reported, not fatal.

## 7. Database migration

None.

## 8. Rollback

Revert the commit. No data migration; tenants created through the screens stay in the database and remain usable.

## 9. Follow-ups

- Add further administrators and users to a tenant (US-105, US-111).
- Close or delete a tenant with data export (later; needs retention rules).
- Customer plans and limits (product decision pending).
- Shared app layout and navigation for platform and tenant areas.
