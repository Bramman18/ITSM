# ADR-0003: Global users with tenant memberships; own sessions

- **Status:** Accepted
- **Date:** 2026-12-15

## Context

MSP administrators must work across several customer tenants (persona 5.8). Customers will also want to sign in with their own identity provider (Entra ID, Okta) later.

## Decision

- `User` is a global login identity (unique email). It holds credentials and MFA state only.
- `Membership` links a user to a tenant, and roles are assigned to the membership (`MembershipRole`). A user's permissions therefore always depend on which tenant they are acting in.
- `Role` is tenant-scoped; system roles are seeded from `src/modules/platform/rbac/catalogue.ts` and marked `isSystem`.
- `Permission` is a global catalogue of `<resource>:<action>` keys defined in code.
- Sessions are server-side rows (`Session`) storing only a SHA-256 hash of a random token held in an `HttpOnly`, `Secure`, `SameSite=Lax` cookie. This allows immediate revocation and "sign out everywhere".
- Passwords will be hashed with Argon2id. MFA (TOTP) is designed in from the start (`mfaEnabled`, `mfaSecret`).
- `isPlatformAdmin` marks Nexora staff; platform administration actions are audited with `tenantId = null`.

SSO (OIDC/SAML) will be added as an additional way to establish the same session, not a replacement for this model.

## Consequences

- Supports MSP cross-tenant access without duplicating users.
- We own password/session security, so auth code needs extra review and tests (OWASP ASVS L2 as the target).
