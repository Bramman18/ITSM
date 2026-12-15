# Authentication design

Decision background: [ADR-0003](../decisions/0003-identity-users-and-memberships.md). Implemented in CR-0003.
Code: `src/modules/platform/auth/`.

## Passwords

- Hashed with **Argon2id** (`@node-rs/argon2`): 19 MiB memory, 2 iterations, 1 lane (OWASP Password Storage Cheat Sheet).
- Rules: 12–128 characters; not a known common password; not one repeated character; must not contain the email name.
- Users always choose their own password through a single-use link. Administrators and scripts never see or set a user's password.
- Follow-up: check new passwords against known breached passwords (Have I Been Pwned k-anonymity API).

## Sign-in

| Rule                                            | Value                                                                    |
| ----------------------------------------------- | ------------------------------------------------------------------------ |
| Error message for wrong email or wrong password | Identical ("Incorrect email or password.")                               |
| Timing for unknown email                        | A dummy Argon2 verification runs so response time matches a real account |
| Lockout                                         | 5 consecutive failures → locked 15 minutes; shown to the user as locked  |
| Invited (no password) or disabled accounts      | Cannot sign in; same generic message                                     |
| CSRF                                            | Next.js Server Actions accept only same-origin POST requests             |

Follow-up: per-IP rate limiting (needs Redis) to slow password spraying across many accounts.

## Sessions

- Random 256-bit token in a cookie; the database stores only its SHA-256 hash (`Session.tokenHash`).
- Cookie: `HttpOnly`, `SameSite=Lax`, `Path=/`; in production `Secure` with the `__Host-` name prefix.
- Idle timeout 30 minutes (last-seen refreshed at most once a minute); absolute timeout 12 hours.
- Sign-out revokes the session in the database, not just the cookie.
- Setting a new password revokes all of the user's sessions.
- A session's active tenant is ignored if the tenant is later suspended.

## Set-up links (`AuthToken`)

- Random 256-bit token; only the SHA-256 hash is stored.
- Single use (consumed with a conditional update, safe against double submission); valid 7 days.
- Issuing a new link cancels earlier unused links for the same purpose.
- Expired, used and unknown links all show the same message.

## Audit events

| Action                                                      | When                                                        |
| ----------------------------------------------------------- | ----------------------------------------------------------- |
| `auth.sign_in`                                              | Successful sign-in (IP, user agent)                         |
| `auth.sign_in_failed`                                       | Wrong password, unknown email, invited or disabled account  |
| `auth.account_locked`                                       | The failure that triggers a lockout                         |
| `auth.sign_in_blocked_locked`                               | Attempt while locked                                        |
| `auth.sign_out`                                             | Sign-out                                                    |
| `auth.password_set`                                         | Password chosen through a set-up link                       |
| `auth.tenant_switched` / `auth.tenant_switch_denied`        | Tenant selection                                            |
| `platform.admin_bootstrapped`                               | Platform super administrator created or re-invited          |
| `platform.tenant_created`                                   | Tenant created (CR-0004)                                    |
| `platform.tenant_admin_invited`                             | Tenant administrator sent a set-up link or access notice    |
| `platform.tenant_suspended` / `platform.tenant_reactivated` | Tenant status change, with reason; suspension ends sessions |

## Platform administration

Pages and server actions under `/app/platform/` call `requirePlatformAdmin()` (`auth/current.ts`): signed-out visitors go to sign-in, signed-in users without `isPlatformAdmin` get a 404 so the area is not revealed. Server actions re-check on every call.

## Two-step login (MFA)

Deferred by product owner decision (2026-12-15). `User.mfaEnabled` and `User.mfaSecret` remain so TOTP can be added later (US-109).
