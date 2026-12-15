# CR-0011: Suspend, reactivate and remove members

| Field        | Value                         |
| ------------ | ----------------------------- |
| Date         | 2026-12-15                    |
| Type         | Feature                       |
| Phase        | Phase 5 – Platform foundation |
| User stories | US-121 (new)                  |
| Status       | Done                          |

## 1. Summary

Organisation administrators can now suspend, reactivate or remove a person, from that person's page in People. Each change needs a reason, which is recorded in the audit log and shown in the person's history.

- **Suspension:** stops access to that organisation at once and keeps the person's roles for later.
- **Removal:** deletes the membership and its roles, but keeps the person's account and all history.

## 2. Reason

This completes the Phase 5 item "User management". When someone leaves, changes job or is under investigation, an administrator must be able to cut their access immediately. Until now the only option was to take away their roles.

## 3. Scope

- **In scope:**
  - New user story US-121.
  - The service function, the server action and its access-registry entry.
  - The member-page controls.
  - Suspension is now checked on every request.
  - Ending access for people who no longer belong anywhere.
  - Audit events and their labels.
  - Tests and documentation.
- **Out of scope:**
  - Editing a person's name or email. This comes with employee records.
  - Suspending a person across every organisation at once. That is the platform's user status and is not needed yet.

## 4. Changes made

| Area                           | Change                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| ------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Database                       | None. Uses the existing `Membership.status` (`SUSPENDED`). No migration.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| Backend                        | `users/service.ts`: new `changeMember(suspend \| reactivate \| remove)`. It runs inside the tenant context with the tenant row locked, checks which status changes are allowed, refuses changes to yourself and to the last active Organisation Administrator, moves the person's sessions in this organisation back to "choose organisation", and audits with the reason. **Shared clean-up:** the "belongs nowhere" step (now `endAccessIfUnattached`) is used by both cancelling an invitation and removing a member, and now ends sessions as well as voiding links. **Auth:** `getTenantAccess` returns `member`, and `getCurrentUser` treats a suspended or removed membership as no active organisation. |
| UI                             | **Member page:** a new "Access" section with a required reason, Suspend or Reactivate, and "Remove from organisation" (which asks for confirmation). It is shown only with `user:manage`, never on your own page, and not for pending invitations. **Feedback:** notices after each change, reasons shown in the history, a notice on People after removal, and audit-log labels for the new events.                                                                                                                                                                                                                                                                                                            |
| Configuration / infrastructure | None. No new dependencies.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Tests                          | **New:** `tests/integration/member-status.test.ts` (6 tests). **Access matrix:** now covers the new action, plus a case where a suspended member's open session is sent back to choosing an organisation. **Other tests:** the audit label test; the static registry tests pick up the new action automatically.                                                                                                                                                                                                                                                                                                                                                                                                |
| Documentation                  | US-121; route access matrix (regenerated); authentication design (audit events, session rule); tenant isolation (system-view use); progress tracker; README; CHANGELOG.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |

## 5. Acceptance criteria and verification

| Story  | Criterion                                                          | How verified                                                                                                                                                                                                                                          | Result |
| ------ | ------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| US-121 | 1 Suspend / reactivate / remove with a reason, audited             | Integration tests (audit metadata checked); browser: all three done on a temporary local member; empty reason blocked by the form                                                                                                                     | Pass   |
| US-121 | 2 Suspension stops access here only; roles kept                    | Integration tests: the organisation is no longer offered, the other organisation still works, sessions here move back to choosing, roles come back after reactivation. Access matrix: an open session of a suspended admin gets "choose organisation" | Pass   |
| US-121 | 3 Removal keeps the account and history; ends access if unattached | Integration tests: membership and roles gone, user kept, sessions ended and links voided when unattached, other organisation's sessions kept otherwise                                                                                                | Pass   |
| US-121 | 4 Not yourself; never the last active administrator                | Integration tests (`self`, `last_admin` for suspend and remove; role changes also respect suspension); browser: no controls on your own page                                                                                                          | Pass   |
| US-121 | 5 Controls only with `user:manage`; status and history shown       | Access matrix (`people.changeMember` needs `user:manage`); browser: status badge, history with reasons, People list                                                                                                                                   | Pass   |
| US-121 | 6 Other organisations' members not reachable                       | Integration test (`not_found`, their membership unchanged); Row-Level Security                                                                                                                                                                        | Pass   |

**Checks:** format, lint, typecheck, 192 tests (18 files), production build.

**Browser:** as the demo administrator, I suspended, reactivated and removed a temporary local member. The audit log shows "Person suspended", "Person reactivated" and "Person removed" with the reasons. The temporary account was deleted afterwards.

## 6. Security review

- **Server-side only:** the action calls `requireActionAccess("people.changeMember")` (`user:manage`) first. The tenant comes from the session. The service works inside `withTenant`, so Row-Level Security also blocks other organisations.
- **Immediate effect:** suspension is checked on every request, not only at sign-in. Even a session that was missed (for example during a race) cannot use the organisation.
- **No lock-out:** the tenant row is locked, as in role changes, so two administrators cannot suspend or remove each other at the same moment and leave the organisation without an active administrator. You cannot suspend or remove yourself.
- **Accountability:** the reason is required and stored in the append-only audit log. Removal records the roles the person held.
- **No data loss:** the person's account, and every audit event about what they did, are kept.

## 7. Database migration

None.

## 8. Rollback

Revert the commit. Memberships suspended in the meantime stay `SUSPENDED`. Without this change they would still have no permissions (as before), but would see the organisation. Reactivate them first if needed.

## 9. Follow-ups

- Phase 5 still has open items: users viewing and ending their own sessions (US-110), and in-app notifications (US-116).
