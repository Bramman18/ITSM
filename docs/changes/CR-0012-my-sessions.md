# CR-0012: See and end sessions

| Field        | Value                         |
| ------------ | ----------------------------- |
| Date         | 2026-12-15                    |
| Type         | Feature                       |
| Phase        | Phase 5 – Platform foundation |
| User stories | US-110 (refined)              |
| Status       | Done                          |

## 1. Summary

- **My sessions:** anyone signed in can open "My sessions", from their name in the header or the home page. It shows where they are signed in: browser and system, IP address, sign-in time, last activity and organisation. They can end any other session, or all of them at once.
- **Administrators:** they can sign a member out of their own organisation on every device, from the member page.

## 2. Reason

Completes the Phase 5 item "Session management". A person who loses a laptop or phone, or sees activity they don't recognise, must be able to cut that device off. US-110 was a "Later" story; the product owner brought it forward on 2026-12-15.

## 3. Scope

- **In scope:**
  - User story refinement.
  - A session service and the browser-description helper.
  - The page, three server actions and their registry entries.
  - The member-page control and navigation links.
  - Audit events and labels.
  - Tests and documentation.
- **Out of scope:**
  - Emails about sign-ins from new devices (with notifications, US-116).
  - Location lookup from IP addresses. It would need an external service, which is not needed now.

## 4. Changes made

| Area                           | Change                                                                                                                                                                                                                                                                                                                                                                                               |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Database                       | None. Uses the existing `Session` fields. No migration.                                                                                                                                                                                                                                                                                                                                              |
| Backend                        | New `auth/sessions.ts`: `listMySessions`, `endMySession`, `endMyOtherSessions`, `countMemberSessions`, `endMemberSessions` (inside the tenant context, so another organisation's member is not found). New `auth/user-agent.ts` turns a User-Agent into, for example, "Chrome 140 on Windows". "Open" uses the same rule as sign-in checks: not revoked, not expired, active in the last 30 minutes. |
| UI                             | New page `/app/account/sessions` (any signed-in user, with or without an organisation). The header name and the home page link to it. **Member page:** for `user:manage`, and not on your own page, it shows "Signed in to this organisation on N devices" and "Sign out of this organisation everywhere". **Labels:** audit-log labels for the new events.                                          |
| Configuration / infrastructure | None. No new dependencies.                                                                                                                                                                                                                                                                                                                                                                           |
| Tests                          | `src/modules/platform/auth/user-agent.test.ts` (8 tests) and `tests/integration/sessions.test.ts` (5 tests). The access matrix covers the new page and the three actions.                                                                                                                                                                                                                            |
| Documentation                  | US-110; route access matrix (regenerated); authentication design; progress tracker; README; CHANGELOG.                                                                                                                                                                                                                                                                                               |

## 5. Acceptance criteria and verification

| Story  | Criterion                                                           | How verified                                                                                                                                                                            | Result |
| ------ | ------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| US-110 | 1 List with device, IP, times, organisation; current marked         | Integration test (only my open sessions: expired, idle, revoked and other people's excluded; current first); browser                                                                    | Pass   |
| US-110 | 2 End one or all others; never the current one or someone else's    | Integration tests (current, another person's and an already ended session refused; ending one, then all others; current kept); browser: ended a second-device session                   | Pass   |
| US-110 | 3 Administrator ends a member's sessions in their organisation only | Integration test (sessions in this organisation ended; sessions in another organisation and with no organisation kept; yourself and non-members refused); browser on a temporary member | Pass   |
| US-110 | 4 Audited with counts                                               | Integration tests check all three events; browser: entries in the audit log                                                                                                             | Pass   |

**Checks:** format, lint, typecheck, 211 tests (20 files), production build.

**Browser:** as the demo administrator I ended a fake second-device session and signed a temporary member out of the organisation. Both temporary records were deleted afterwards. There were no server errors.

## 6. Security review

- **Own sessions only:** every query is limited to the signed-in user's id. Another person's session id behaves like an unknown one, so session ids cannot be probed.
- **Current session:** it cannot be ended from the list, which avoids confusing half-signed-out states; signing out does that.
- **Tenant boundary:** administrators only see and end sessions working in their organisation. The member lookup runs under Row-Level Security, and sessions elsewhere are not counted, which would otherwise reveal activity in other organisations.
- **Privacy:** the page shows the IP address and browser that were already recorded at sign-in, only to the person themselves. The administrator view shows a count, not details.
- **Effect:** ending a session sets `revokedAt`; that device's next request is treated as signed out.

## 7. Database migration

None.

## 8. Rollback

Revert the commit. Sessions ended in the meantime stay ended.

## 9. Follow-ups

- In-app notifications (US-116), the last open Phase 5 item. They could include "new sign-in" notices.
