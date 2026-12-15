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
- A session's active tenant is ignored if the tenant is later suspended, or if the person's membership there is suspended or removed (CR-0011); they go back to choosing an organisation.
- **My sessions** (`/app/account/sessions`, CR-0012): people see their open sessions (browser and system from the User-Agent, IP, sign-in, last activity, organisation) and end any other one, or all others. The current session is ended only by signing out. A session id that is not the person's own is treated as unknown.
- Organisation administrators (`user:manage`) can end a member's sessions **working in their organisation** from the member page; sessions in other organisations are neither counted nor touched.

## Set-up and reset links (`AuthToken`)

- Random 256-bit token; only the SHA-256 hash is stored.
- Single use (consumed with a conditional update, safe against double submission).
- Set-up links (`/set-password`, invitations) are valid 7 days; reset links (`/reset-password`, forgotten password) 1 hour. A link only works on its own page.
- Issuing a new link cancels earlier unused links for the same purpose; using any link cancels all of the person's other outstanding links.
- Disabled and locked accounts cannot use links. Only accepting an invitation changes the account status (to Active).
- Expired, used and unknown links all show the same message.

## Forgotten password (CR-0006)

- `/forgot-password` always shows the same message. The lookup and email run after the response (`after()`), so timing does not reveal whether the account exists.
- Active accounts get a reset link; invited people who never set a password get a fresh set-up link; disabled, locked and unknown emails get nothing.
- At most 3 emails per account per hour, counted from `auth.password_reset_requested` audit events.
- A successful reset ends all sessions, clears the lockout counter and emails the owner that the password changed.

## Audit events

People with `audit:read` can read their organisation's events on the Audit log page (`/app/audit`, CR-0008). Events without a tenant (platform set-up, password-reset requests) are not shown there.

The database refuses to change or delete audit events (CR-0009, migration `audit_events_append_only`). Deleting a tenant or user only clears the link to it and keeps the event. Maintenance deletes, such as test clean-up, must run in a transaction that first calls `set_config('nexora.audit_maintenance', 'on', true)`.

| Action                                                                  | When                                                                                                                                     |
| ----------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `auth.sign_in`                                                          | Successful sign-in (IP, user agent)                                                                                                      |
| `auth.sign_in_failed`                                                   | Wrong password, unknown email, invited or disabled account                                                                               |
| `auth.account_locked`                                                   | The failure that triggers a lockout                                                                                                      |
| `auth.sign_in_blocked_locked`                                           | Attempt while locked                                                                                                                     |
| `auth.sign_out`                                                         | Sign-out                                                                                                                                 |
| `auth.password_set`                                                     | Password chosen through a set-up link                                                                                                    |
| `auth.password_reset_requested`                                         | Forgot-password request; metadata has the email and outcome (`sent_reset`, `sent_setup`, `unknown_email`, `not_allowed`, `rate_limited`) |
| `auth.password_reset`                                                   | Password changed through a reset link                                                                                                    |
| `auth.session_ended` / `auth.other_sessions_ended`                      | A person ended one or all of their other sessions (CR-0012)                                                                              |
| `auth.tenant_switched` / `auth.tenant_switch_denied`                    | Tenant selection                                                                                                                         |
| `platform.admin_bootstrapped`                                           | Platform super administrator created or re-invited                                                                                       |
| `platform.tenant_created`                                               | Tenant created (CR-0004)                                                                                                                 |
| `platform.tenant_admin_invited`                                         | Tenant administrator sent a set-up link or access notice                                                                                 |
| `platform.tenant_suspended` / `platform.tenant_reactivated`             | Tenant status change, with reason; suspension ends sessions                                                                              |
| `auth.permission_denied`                                                | Page or action refused; metadata lists the missing permissions (CR-0005)                                                                 |
| `user.invited` / `user.invitation_resent` / `user.invitation_cancelled` | Invitation lifecycle (CR-0005)                                                                                                           |
| `user.suspended` / `user.reactivated` / `user.removed`                  | Member access changed by an administrator, with reason (CR-0011); removal also lists the roles held                                      |
| `user.sessions_ended`                                                   | An administrator ended a member's sessions in the organisation, with the number ended (CR-0012)                                          |
| `role.assignment_changed`                                               | A member's roles changed; metadata has `before` and `after`                                                                              |
| `organisation.updated`                                                  | Organisation profile changed; metadata has the changed fields as `before` and `after` (CR-0007)                                          |
| `department.created` / `department.updated` / `department.deleted`      | Department changes, with `before` and/or `after` values (CR-0007)                                                                        |
| `location.created` / `location.updated` / `location.deleted`            | Location changes, with `before` and/or `after` values (CR-0007)                                                                          |

## Permission checks

All checks run on the server in `auth/current.ts`; the navigation only hides links and is not a security control.

- **Registry (CR-0009):** every page, server action and API route is listed in `rbac/access.ts` with the access it needs. Pages call `requirePageAccess("<route>")` and actions call `requireActionAccess("<action>")` first; both read the registry. The full result for every caller is in the [route access matrix](route-access.md).
- No session → sign-in page; no active tenant → home page to choose one; missing permission or not a platform administrator → 404 and an `auth.permission_denied` audit event naming the missing permissions and the page or action (`target`).
- The database enforces the tenant boundary too (Row-Level Security, CR-0010): see [tenant isolation](tenant-isolation.md).
- Server actions check again on every call; they never trust that the request came from the page. The tenant always comes from the session, never from form data or the address (a test checks every tenant page and action).
- Tests: `src/modules/platform/rbac/access.test.ts` fails if a page, action or API route is unregistered or skips its guard; `tests/integration/access-matrix.test.ts` signs in as every system role, a platform administrator and a user without an organisation, and checks every page and action gives the documented result.
- Role changes apply on the next request, because permissions are loaded per request from the database.

## Two-step login (MFA)

Deferred by product owner decision (2026-12-15). `User.mfaEnabled` and `User.mfaSecret` remain so TOTP can be added later (US-109).
