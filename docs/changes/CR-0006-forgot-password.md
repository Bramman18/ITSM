# CR-0006: Forgot password (self-service reset)

| Field        | Value                         |
| ------------ | ----------------------------- |
| Date         | 2026-12-15                    |
| Type         | Feature                       |
| Phase        | Phase 5 – Platform foundation |
| User stories | US-120                        |
| Status       | Done                          |

## 1. Summary

People who forget their password can request a reset link from the sign-in page. The link is emailed, works once and expires after 1 hour; setting a new password ends all sessions and sends a "your password was changed" email. The request page never reveals whether an email has an account.

## 2. Reason

Until now a forgotten password could only be fixed by an administrator re-sending a set-up link, or by re-running the super-admin bootstrap command. Self-service reset is a baseline expectation (NFR security, master plan Phase 5 authentication).

## 3. Scope

- **In scope:** "Forgot password?" link, request page, reset page, reset email, password-changed email, rate limit, audit events; set-up and reset links share one code path.
- **Out of scope:** reset by SMS or authenticator, administrator-triggered reset for active users, checking new passwords against breach lists (follow-up already noted on US-106), a durable background email queue.

## 4. Changes made

| Area                           | Change                                                                                                                                                                                                                                                                                                                                                                        |
| ------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Database                       | No schema change: uses the existing `PASSWORD_RESET` value of `AuthTokenPurpose`.                                                                                                                                                                                                                                                                                             |
| Backend / API                  | `auth/service.ts`: link functions generalised (`issuePasswordLink`, `describePasswordLink`, `completePasswordLink`); completing any link now voids the user's other outstanding links and no longer re-activates locked accounts. New `auth/password-reset.ts` (`requestPasswordReset`, `completePasswordReset`). Policy: `resetLinkValidMinutes` 60, `resetEmailsPerHour` 3. |
| UI                             | `/forgot-password`, `/reset-password`; "Forgot password?" link and "password changed" notice on sign-in; the new-password form is shared by set-up and reset pages.                                                                                                                                                                                                           |
| Configuration / infrastructure | None. No new dependencies.                                                                                                                                                                                                                                                                                                                                                    |
| Documentation                  | US-120; authentication design (reset links, audit events); README; CHANGELOG.                                                                                                                                                                                                                                                                                                 |

## 5. Acceptance criteria and verification

| Story  | Criterion                                                                                   | How verified                                                                | Result |
| ------ | ------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- | ------ |
| US-120 | 1 "Forgot password?" link and email form                                                    | Browser                                                                     | Pass   |
| US-120 | 2 Same message and timing for any email                                                     | Browser: unknown and real email show identical page; work runs in `after()` | Pass   |
| US-120 | 3 1-hour single-use link; newer replaces older; invited → set-up; disabled/locked → nothing | Integration tests; browser (link reused → "invalid")                        | Pass   |
| US-120 | 4 Max 3 emails per account per hour                                                         | Integration test (4th and 5th ignored; allowed again after an hour)         | Pass   |
| US-120 | 5 Same password rules; sessions end; lockout cleared; change email                          | Integration tests; browser (email in server log, sign-in works)             | Pass   |
| US-120 | 6 Requests and resets audited                                                               | Integration tests; database rows checked after browser test                 | Pass   |

Checks: format, lint, typecheck, 64 tests (7 files), production build.

## 6. Security review

- **No account discovery:** the request page shows one fixed message; the lookup and email run after the response (`after()`), so response time does not depend on whether the account exists.
- **Tokens:** 256-bit random, only the SHA-256 hash stored; single-use by a conditional update; 1-hour expiry; reset and set-up links are not interchangeable.
- **Abuse:** at most 3 emails per account per hour, counted from the audit log, so the feature cannot be used to flood someone's inbox.
- **Account state:** disabled and locked accounts get no link and cannot use an existing one; a reset no longer changes the account status (only an accepted invitation activates an account).
- **After reset:** every session ends, all other outstanding links are voided, the lockout counter is cleared, and the owner is emailed so an unexpected change is noticed.
- **Audit:** `auth.password_reset_requested` (email and outcome; no actor because the person is not signed in) and `auth.password_reset`.
- **Known limit:** `after()` is best-effort; if the server stops at that moment the email is not sent and the person simply asks again. A durable job queue comes with background jobs later.

## 7. Database migration

None.

## 8. Rollback

Revert the commit. Unused reset links left in `AuthToken` expire within an hour and are harmless.

## 9. Follow-ups

- Check new passwords against a breached-password list (also for set-up).
- Durable email delivery through a job queue when background jobs are introduced.
- Administrator-triggered "force password reset" for a member.
