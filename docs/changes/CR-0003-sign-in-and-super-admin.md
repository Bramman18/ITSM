# CR-0003: Sign-in, sessions and platform super administrator set-up

| Field        | Value                                                    |
| ------------ | -------------------------------------------------------- |
| Date         | 2026-12-15                                               |
| Type         | Feature                                                  |
| Phase        | Phase 5 – Platform foundation                            |
| User stories | US-106, US-107, US-108, US-117, US-118 (US-109 deferred) |
| Status       | Done                                                     |

## 1. Summary

Users can now choose a password through a single-use emailed link, sign in, choose their organisation and sign out. The platform super administrator (bramman119@gmail.com) is created by a command that sends a set-up link rather than taking a password. Emails go through Gmail SMTP, or are printed to the log when Gmail is not configured.

## 2. Reason

Master plan Phase 5 steps 3–5 (user management, authentication, session management). Product owner decisions on 2026-12-15: super administrator is bramman119@gmail.com; email via Gmail; two-step login not required for now.

## 3. Scope

- **In scope:** password set-up links, sign-in, lockout, server-side sessions, sign-out, tenant selection, super administrator bootstrap, Gmail email sending, audit events for all of these, demo login for local development.
- **Out of scope:** forgot-password self-service, user invitations by organisation administrators (US-105), tenant management screens (US-101/102), permission checks on business pages (US-113), two-step login (US-109, deferred), per-IP rate limiting, breached-password check.

## 4. Changes made

| Area                           | Change                                                                                                                                                                                                                                                                                                                                                                                                                |
| ------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Database                       | Migration `add_auth_tokens`: `AuthToken` table + `AuthTokenPurpose` enum. Seed now gives the demo admin a local-only password and refuses to run in production.                                                                                                                                                                                                                                                       |
| Backend / API                  | `src/modules/platform/auth/` — password rules and Argon2id hashing, token generation, lockout and session policy, sign-in / session / tenant / set-up link service, current-user data access layer. `src/modules/platform/audit/audit.ts` — audit writer. `src/server/email.ts` — Gmail SMTP sender with log fallback. `src/server/request-info.ts` — client IP and user agent. Command `npm run platform:bootstrap`. |
| UI                             | `/sign-in`, `/set-password`, `/app` (signed-in home with organisation choice and sign-out); "Sign in" link on the home page. Minimal shared UI components.                                                                                                                                                                                                                                                            |
| Configuration / infrastructure | New dependencies: `@node-rs/argon2` (prebuilt, no install scripts), `nodemailer`. Removed `vite-tsconfig-paths` (Vite now resolves paths natively). New `.env` settings for SMTP. CI now migrates and seeds before running tests, because tests include database integration tests.                                                                                                                                   |
| Documentation                  | User stories US-106/107/108 updated, US-109 deferred, US-117/118 added; NFR-003 updated; new `docs/07-security/authentication.md`; schema overview; local development guide (demo login, bootstrap, Gmail set-up, tests).                                                                                                                                                                                             |

## 5. Acceptance criteria and verification

| Story  | Criterion                                                                                              | How verified                                                                                | Result |
| ------ | ------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------- | ------ |
| US-106 | Link single-use, 7 days, hash only                                                                     | Integration tests; browser: used link shows "invalid"                                       | Pass   |
| US-106 | Password rules; Argon2id                                                                               | Unit + integration tests; browser: "too common" message shown                               | Pass   |
| US-106 | Same message for expired/used/unknown links                                                            | Integration tests; browser with bogus link                                                  | Pass   |
| US-107 | Same message for wrong email and wrong password                                                        | Integration test; browser                                                                   | Pass   |
| US-107 | Lockout after 5 failures, 15 minutes                                                                   | Unit + integration tests                                                                    | Pass   |
| US-107 | Server-side session; HttpOnly cookie                                                                   | Integration test; browser: cookie not readable by scripts                                   | Pass   |
| US-107 | Idle 30 min / absolute 12 h                                                                            | Unit + integration tests                                                                    | Pass   |
| US-107 | Sign-out revokes server session                                                                        | Integration test; browser: `/app` redirects to sign-in after sign-out                       | Pass   |
| US-107 | Sign-ins audited with IP and user agent                                                                | Integration test                                                                            | Pass   |
| US-108 | One tenant chosen automatically; only active tenants offered; switching audited; other tenants refused | Integration tests; browser: demo admin lands in ABC Technologies                            | Pass   |
| US-117 | Command creates super admin with link, no password; re-run cancels old link; audited                   | Integration tests; run for bramman119@gmail.com                                             | Pass   |
| US-118 | Log fallback without Gmail settings                                                                    | Integration test; command output                                                            | Pass   |
| US-118 | Real Gmail delivery                                                                                    | 2026-12-15: `platform:bootstrap` for bramman119@gmail.com — Gmail SMTP accepted the message | Pass   |

Checks: format, lint, typecheck, 35 tests (unit + integration), production build.

## 6. Security review

- Passwords: Argon2id (OWASP parameters); never logged, never accepted by scripts.
- Tokens (session and link): 256-bit random, stored as SHA-256 hashes only.
- No account discovery: identical errors and dummy hash timing for unknown emails. Exception, by design (US-107): a locked account reports that it is locked.
- Sessions: HttpOnly, SameSite=Lax, Secure + `__Host-` in production; revocable; idle and absolute limits; all revoked on password change.
- Tenant selection re-checks membership and tenant status on the server; denied attempts are audited.
- Server Actions re-read the session; Next.js restricts them to same-origin requests.
- Gmail App Password only in `.env`; errors are logged without credentials.
- Known gaps (follow-ups): per-IP rate limiting, breached-password check, MFA (deferred).
- `npm audit`: unchanged — only the known Prisma CLI `effect` finding (see CR-0001).

## 7. Database migration

`20261215054647_add_auth_tokens` — adds a new table and enum only; backward compatible; no data change.

## 8. Rollback

Revert the commit and run `npx prisma migrate resolve --rolled-back 20261215054647_add_auth_tokens` after dropping the `AuthToken` table and `AuthTokenPurpose` type. Existing users and sessions are unaffected.

## 9. Follow-ups

- Forgot-password self-service (reuses `AuthToken` with `PASSWORD_RESET`).
- Organisation administrators invite users (US-105) — will reuse set-up links.
- Tenant management for the super administrator (US-101, US-102).
- Server-side permission enforcement helpers and tests (US-113), Row-Level Security (US-114).
- Per-IP rate limiting when Redis is introduced; breached-password check.
