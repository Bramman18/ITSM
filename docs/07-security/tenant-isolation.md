# Tenant isolation

How Nexora keeps each customer organisation's (tenant's) data apart. Decision: [ADR-0002](../decisions/0002-multi-tenancy-model.md).

## Three layers

| Layer       | What it does                                                                                                                                                                                    | Checked by                                                                                         |
| ----------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| Application | Pages and actions take the tenant from the signed-in session, never from the form or address. Every service query filters by that tenant.                                                       | `src/modules/platform/rbac/access.test.ts`, `tests/integration/tenant-isolation.test.ts` (CR-0009) |
| Access      | Every page and action declares the permission it needs; refusals are "not found" and audited.                                                                                                   | `tests/integration/access-matrix.test.ts`, [route access matrix](route-access.md) (CR-0009)        |
| Database    | PostgreSQL Row-Level Security: tenant-owned rows are visible and writable only inside a transaction that names their tenant. A forgotten filter returns nothing instead of other tenants' data. | `tests/integration/row-level-security.test.ts`, `src/server/db.test.ts` (CR-0010)                  |

## Row-Level Security

**Protected tables:** Organisation, Department, Location, Membership, Role, MembershipRole, RolePermission, AuditEvent, Notification (CR-0014), Employee (CR-0015), Application (CR-0016), AccessRequest and AccessApproval (CR-0018), AccessReview and AccessReviewItem (CR-0019), TenantFeature (CR-0017; a tenant can read its own rows but never write them). A test fails if a table with a `tenantId` column is added without protection. Session is the only exception: it belongs to the user, and its `tenantId` only records the organisation they are working in.

**How code reaches tenant data** (`src/server/db.ts`):

- `withTenant(tenantId, (tx) => …)` runs a transaction with `app.tenant_id` set for that transaction only, so the setting cannot leak to another request through the connection pool.
- `db` used directly sees no tenant rows at all. It is for tables that belong to no tenant (users, sessions, sign-in links, tenants, the permission catalogue).
- `systemDb` sees every tenant (`app.bypass_rls`). It is only for work that crosses tenants by design, listed below.

**Audit events:** any context may append an event (sign-in records events for a tenant before a tenant context exists). Reading is limited to the tenant; platform events without a tenant are read only through the system view. Changing and deleting are refused by the append-only trigger (CR-0009).

**Database logins:**

| Login                                            | Used by                           | Row-Level Security                                                                |
| ------------------------------------------------ | --------------------------------- | --------------------------------------------------------------------------------- |
| Owner (`DATABASE_ADMIN_URL`, `nexora` locally)   | Migrations, `npm run db:app-user` | Bypassed (owner/superuser). Never used by the app.                                |
| App login (`DATABASE_URL`, `nexora_web` locally) | The running app, tests, seed      | Applies. Member of `nexora_app`; not a superuser; no TRUNCATE, no schema changes. |

## Uses of the system view

Each is cross-tenant by nature. `src/server/db.test.ts` fails if `systemDb` appears anywhere else; adding a use means adding it here.

| File                                          | Why it must see across tenants                                                                                                                                       |
| --------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/modules/platform/auth/service.ts`        | Listing the organisations a signed-in person belongs to, to choose or switch organisation. Only that person's memberships.                                           |
| `src/modules/platform/auth/password-reset.ts` | Rate limit for reset emails, counted from platform audit events (they have no tenant).                                                                               |
| `src/modules/platform/users/service.ts`       | After cancelling an invitation or removing a member: does the person still belong to any organisation? If not, their set-up links are voided and their sessions end. |
| `src/modules/platform/tenants/service.ts`     | Platform administration (create, list, suspend tenants, switch their features). Only platform administrators reach it (route access matrix).                         |

The development seed (`prisma/seed.ts`) also uses the bypass, as it sets up several tenants.

## Limits

- The bypass and tenant settings are ordinary transaction settings. Code running with the app login could set them itself; the protection is against mistakes (a missing filter, a wrong id) and is backed by the code checks above, not against an attacker who can run arbitrary SQL. Moving system work to a separate login with its own privileges is possible later if needed.
- The owner login bypasses Row-Level Security. Keep it out of the running application (`npm run db:app-user` refuses to make the app login the same as the owner).
