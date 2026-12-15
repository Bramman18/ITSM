# CR-0014: In-app notifications

| Field        | Value                         |
| ------------ | ----------------------------- |
| Date         | 2026-12-15                    |
| Type         | Feature                       |
| Phase        | Phase 5 – Platform foundation |
| User stories | US-116 (refined)              |
| Status       | Done                          |

## 1. Summary

Nexora now tells people, inside the application, when something changes for them.

- **The bell:** a bell in the header shows the unread count for the organisation they are working in. The Notifications page lists their notifications; opening one marks it read and takes them to the related page.
- **What triggers one:** being added to an organisation, a change to your roles, restored access, or an administrator signing you out.
- **For other modules:** a single function, `notify`, lets later modules (approvals, alerts) send notifications the same way.

This completes Phase 5.

## 2. Reason

This was the last open Phase 5 item ("Notification framework"). The product owner brought US-116 forward on 2026-12-15. Later modules, such as access approvals in Phase 6, need a standard way to tell people that something is waiting for them.

## 3. Scope

- **In scope:**
  - The Notification table, with Row-Level Security.
  - The notifications module and the four triggers.
  - The page, two actions and the header bell.
  - Tests and documentation.
- **Out of scope:**
  - Live updates without reloading the page.
  - Email copies or digests of notifications.
  - Per-person notification preferences.
  - Deleting old notifications. Each list shows the latest 100; clean-up comes with data retention rules.

## 4. Changes made

| Area                           | Change                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| ------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Database                       | Migration `notifications`: table `Notification` (tenant, recipient, actor, type, title, body, link, `readAt`), indexed by tenant, recipient and time. Forced Row-Level Security with the standard `tenant_isolation` policy. The app role's access comes from the default privileges set in CR-0010.                                                                                                                                                                  |
| Backend                        | New module `platform/notifications`. `notify()` creates notifications inside the caller's tenant transaction. It skips the person who acted, removes duplicates, and refuses links outside `/app`. It also provides `countUnread`, `listNotifications`, `openNotification` (recipient only) and `markAllRead`. **Triggers:** invitations and tenant creation ("You were added to …"), role changes (with before and after), reactivation, and administrator sign-out. |
| UI                             | Header bell with the unread count, for people with an active organisation. New page `/app/notifications`: newest first, unread ones highlighted, actor and time shown, and "Mark all as read". Both actions refresh the shared header.                                                                                                                                                                                                                                |
| Configuration / infrastructure | None. No new dependencies.                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Tests                          | `tests/integration/notifications.test.ts` (7 tests) and `notifications/service.test.ts` (link safety, 11 cases). The access matrix covers the new page and actions, and the Row-Level Security coverage test covers the new table.                                                                                                                                                                                                                                    |
| Documentation                  | US-116; route access matrix (regenerated); code structure guide; tenant isolation; schema overview; progress tracker (Phase 5 done); README; CHANGELOG.                                                                                                                                                                                                                                                                                                               |

## 5. Acceptance criteria and verification

| Story  | Criterion                                                | How verified                                                                                                                                                                                                | Result |
| ------ | -------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| US-116 | 1 Bell with unread count; list newest first              | Browser: bell showed 1, the page listed it with actor and time                                                                                                                                              | Pass   |
| US-116 | 2 Tenant-scoped and recipient-only, Row-Level Security   | Integration tests: another person, and the same person in another organisation, cannot open or list it; a write from another tenant's context is refused; the coverage test confirms the table is protected | Pass   |
| US-116 | 3 Opening marks read and follows the link; mark all read | Integration tests (only my notifications change); browser: opening went to the linked page and cleared the bell                                                                                             | Pass   |
| US-116 | 4 The four triggers; never about your own action         | Integration tests for all four triggers plus tenant creation; the acting administrator receives nothing; browser: a role change by the admin reached the member                                             | Pass   |
| US-116 | 5 Same transaction; not audited                          | Integration test: a failed transaction leaves no notification                                                                                                                                               | Pass   |
| US-116 | 6 One function for other modules                         | `notify()` used by the users, sessions and tenants modules                                                                                                                                                  | Pass   |

**Checks:** format, lint, typecheck, 234 tests (22 files), production build.

**Browser:** as the demo admin I changed a temporary member's roles. Signed in as that member, I saw the bell and the notification, opened it, and the count cleared. The test also found that the bell stayed stale after opening, which is now fixed by refreshing the shared layout. The temporary account was deleted afterwards.

## 6. Security review

- **Isolation:** Row-Level Security keeps notifications inside their organisation. Every query also filters by the recipient, so colleagues cannot read each other's notifications, even with an id.
- **No open redirects:** links are checked when a notification is written and again when it is opened. Only paths under `/app` are followed, and the link is always taken from the stored record, never from the form.
- **No information leaks:** a notification's text is written for its recipient and only names their own organisation and roles. The people page does not reveal notification contents.
- **Integrity:** a notification is created in the same transaction as its change, so it cannot claim something that was rolled back.

## 7. Database migration

`20261215181001_notifications`: creates the table, its indexes and foreign keys, and the Row-Level Security policy. No changes to existing data. Applied with `npm run db:deploy`. No `db:app-user` rerun is needed, because the default privileges already cover the new table.

## 8. Rollback

Revert the commit and drop the table: `DROP TABLE "Notification";`. Then delete the migration row from `_prisma_migrations`.

## 9. Follow-ups

- Live bell updates without a page reload, and optional email copies (later in the notification framework).
- Phase 6 access approvals will use `notify()` to tell approvers and requesters.
