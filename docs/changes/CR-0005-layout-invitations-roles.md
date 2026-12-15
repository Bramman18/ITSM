# CR-0005: App layout, user invitations and role assignment

| Field        | Value                         |
| ------------ | ----------------------------- |
| Date         | 2026-12-15                    |
| Type         | Feature                       |
| Phase        | Phase 5 – Platform foundation |
| User stories | US-105, US-111, US-119        |
| Status       | Done                          |

## 1. Summary

Every signed-in page now shares a header with navigation filtered by permission, the current organisation and sign-out. Organisation administrators can see the people in their tenant, invite new people with chosen roles, re-send or cancel pending invitations, and change anyone's roles. The last active Organisation Administrator is protected. Pages and actions check permissions on the server through a new `requireTenantPermission()` helper, which audits denials.

## 2. Reason

Master plan Phase 5 ("user invitation", "RBAC"). After CR-0004 a tenant had only its first administrator; this lets customers onboard their own staff with least-privilege roles. The shared layout is needed before more modules add pages.

## 3. Scope

- **In scope:** app header and navigation; People list, invite, person detail; re-send and cancel invitation; role assignment with last-admin protection; server-side permission helper with denial audit; shared access email used by tenant creation and invitations.
- **Out of scope:** suspending or removing active members, custom roles (US-112), session management (US-110), automated route-by-role test matrix (rest of US-113), database row-level security (US-114), search and paging on the People list.

## 4. Changes made

| Area                           | Change                                                                                                                                                                                                                                                            |
| ------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Database                       | No schema change.                                                                                                                                                                                                                                                 |
| Backend / API                  | `users/service.ts` (list, invite, re-send, cancel, set roles); `users/access-email.ts` (shared email, now also used by tenant creation); `requireTenantPermission()`, `hasPermissions()` and denial audit in `auth/current.ts`; `Actor` type in `audit/audit.ts`. |
| UI                             | `app/app/layout.tsx` header with `NavLinks`; `components/page-shell.tsx` shared page frame; `/app/people`, `/app/people/invite`, `/app/people/[userId]`; home page simplified (header moved to layout); tenant pages use the shared frame.                        |
| Configuration / infrastructure | None. No new dependencies.                                                                                                                                                                                                                                        |
| Documentation                  | US-105 and US-111 refined and Done; new US-119 (navigation); authentication design (permission checks, new audit events); README; CHANGELOG.                                                                                                                      |

## 5. Acceptance criteria and verification

| Story  | Criterion                                                 | How verified                                                     | Result |
| ------ | --------------------------------------------------------- | ---------------------------------------------------------------- | ------ |
| US-105 | 1 Name, email, roles; needs `user:manage` + `role:manage` | Browser as org admin; Employee (no permissions) gets 404         | Pass   |
| US-105 | 2 New person gets a single-use 7-day link                 | Integration test; browser (link from log, password set)          | Pass   |
| US-105 | 3 Existing account: membership added, password untouched  | Integration test                                                 | Pass   |
| US-105 | 4 Existing member rejected                                | Integration test                                                 | Pass   |
| US-105 | 5 Pending shown; re-send and cancel (link voided)         | Integration test; browser shows pending panel                    | Pass   |
| US-105 | 6 Invite, re-send, cancel audited                         | Integration test; browser history                                | Pass   |
| US-111 | 1 Only `role:manage` changes roles; others read-only      | Server action check; page shows disabled boxes without it        | Pass   |
| US-111 | 2 At least one role                                       | Integration test                                                 | Pass   |
| US-111 | 3 Last active Organisation Administrator protected        | Integration test (incl. pending admin not counted); browser      | Pass   |
| US-111 | 4 Effective on next request                               | Integration test (`getTenantAccess`); browser (Priya's roles)    | Pass   |
| US-111 | 5 Audited with old and new roles                          | Integration test; browser history "Employee → Employee, Manager" | Pass   |
| US-119 | 1 Header on every `/app` page                             | Browser                                                          | Pass   |
| US-119 | 2 Navigation filtered by permission                       | Browser: admin sees People; employee/manager does not            | Pass   |
| US-119 | 3 Current area highlighted                                | Browser                                                          | Pass   |
| US-119 | 4 Forbidden pages return 404 and are audited              | Browser + `auth.permission_denied` rows in database              | Pass   |

Checks: format, lint, typecheck, 56 tests (6 files), production build.

## 6. Security review

- **Authorisation:** every People page and server action calls `requireTenantPermission()`; actions re-check rather than trusting the page. The tenant always comes from the session, never from the form, so a user cannot act on another tenant by editing ids.
- **Least privilege:** inviting needs both `user:manage` and `role:manage`, so nobody can grant roles without role permission.
- **Account safety:** inviting an existing account never changes their password or name and issues no set-up link; the confirmation is the same for new and existing people, so the screen does not reveal whether an email already has a Nexora account. Emails never name other tenants.
- **Lock-out prevention:** removing Organisation Administrator from the last active administrator is refused; role changes lock the tenant row (`SELECT … FOR UPDATE`) so two administrators cannot remove each other at the same moment. Cancelling the only administrator's invitation is refused.
- **Cancelled invitations:** the membership is removed, and if the person belongs to no other tenant their unused set-up links are voided.
- **Audit:** `user.invited`, `user.invitation_resent`, `user.invitation_cancelled`, `role.assignment_changed` (before/after), `auth.permission_denied` (missing permissions).

## 7. Database migration

None.

## 8. Rollback

Revert the commit. No data migration; memberships and roles created through the screens remain valid.

## 9. Follow-ups

- Suspend or remove active members and end their sessions (new story).
- Search and paging on the People list once tenants grow.
- Route-by-role automated test matrix (rest of US-113) and database row-level security (US-114).
- Forgot-password flow (US-107 follow-up) for people who lose their password.
