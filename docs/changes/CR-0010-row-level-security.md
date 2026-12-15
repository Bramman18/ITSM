# CR-0010: PostgreSQL Row-Level Security

| Field        | Value                         |
| ------------ | ----------------------------- |
| Date         | 2026-12-15                    |
| Type         | Security hardening            |
| Phase        | Phase 5 – Platform foundation |
| User stories | US-114 (criterion 4)          |
| Status       | Done                          |

## 1. Summary

The database itself now keeps organisations (tenants) apart. Rows in tenant-owned tables can be seen and changed only inside a transaction that names their tenant. A query that forgets its tenant filter now returns nothing, instead of other customers' data.

The application connects with its own database login. That login is not a superuser and has no way to skip these rules. Work that must cross tenants by design uses a separate "system view", and the code is only allowed to use it in four files, which are documented and checked by a test.

## 2. Reason

This is layer 3 of ADR-0002, required before the first commercial release. It completes US-114 and the Phase 5 item "Tenant-level access control". Layers 1 and 2 (application filtering and tests, CR-0009) depend on every query being written correctly; this layer does not.

## 3. Scope

- **In scope:**
  - Row-Level Security policies on all eight tenant-owned tables.
  - The application database role and its login.
  - The tenant context helper and the system view.
  - Moving every service onto them.
  - Test fixtures, CI and the seed.
  - Database tests and static checks.
  - Documentation.
- **Out of scope:**
  - A separate database login for system work. This is recorded as a limit in section 6.
  - Encryption at rest (an infrastructure item for the hosting phase).

## 4. Changes made

| Area                           | Change                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| ------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Database                       | Migration `row_level_security`. **Policies:** forced Row-Level Security with `tenant_isolation` policies on Organisation, Department, Location, Membership and Role; link-table policies on MembershipRole (membership and role must both be in the tenant) and RolePermission. **AuditEvent:** reads limited to the tenant; inserts allowed in any context; deletes only with the bypass. **Roles and helpers:** the `nexora_app` role (no login, not a superuser, no BYPASSRLS, data privileges only, no access to the migration history) and the helper functions `nexora_tenant_id()` and `nexora_rls_bypass()`.                          |
| Backend                        | `src/server/db.ts`: `withTenant(tenantId, tx => …)` sets `app.tenant_id` for one transaction; `systemDb` is a second pool with `app.bypass_rls=on`. **Services:** the organisation, people, audit-search and permission-loading code now runs inside `withTenant`. **System view:** platform tenant administration, listing a person's organisations, the reset-email rate limit, and the "still a member anywhere?" check after cancelling an invitation use `systemDb`. **Audit writer:** `writeAudit` inserts without reading the row back. Events can then be recorded before a tenant context exists, for example when access is denied. |
| UI                             | No visible change.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Configuration / infrastructure | New `DATABASE_ADMIN_URL` (schema owner, migrations only). `DATABASE_URL` is now the application login `nexora_web`. **Setup:** new `npm run db:app-user` (`scripts/create-app-login.ts`) creates or updates that login and refuses to reuse the owner account. **Config:** `prisma.config.ts` migrates with the admin URL; CI creates the login after migrating; the seed uses the bypass. No new dependencies (`pg` was already installed).                                                                                                                                                                                                  |
| Tests                          | New `tests/integration/row-level-security.test.ts` (9 tests) and `src/server/db.test.ts` (static checks: only `db.ts` enables the bypass; `systemDb` only in documented files). Existing integration tests now run their services under the application login; their fixtures use the system view through `tests/integration/helpers.ts`.                                                                                                                                                                                                                                                                                                     |
| Documentation                  | New `docs/07-security/tenant-isolation.md`. **Updated:** US-114, ADR-0002 status, schema overview, authentication design, local setup guide (including how to upgrade an existing checkout), master-plan tracker, README, CHANGELOG.                                                                                                                                                                                                                                                                                                                                                                                                          |

## 5. Acceptance criteria and verification

| Story  | Criterion                              | How verified                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | Result |
| ------ | -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| US-114 | 4 Row-Level Security as a second layer | `row-level-security.test.ts`. **Login:** the app login is neither a superuser nor BYPASSRLS. **Coverage:** every table with `tenantId` is protected (only Session is excepted). **No context:** nothing is visible without a tenant context. **Inside a context:** exactly one tenant is visible, even with no filter. **Writes:** writes into another tenant, moving rows across and cross-tenant role links are refused. **Pool:** no context leaks through the connection pool, including after a failed transaction. **Audit:** events can be written anywhere but read only in their tenant. | Pass   |
| US-114 | 1–3, 5 still hold under the app login  | All CR-0009 suites (access matrix, tenant isolation, audit immutability) now run against the restricted login                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | Pass   |
| —      | System view kept small                 | `src/server/db.test.ts`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | Pass   |

**Checks:**

- **Code and build:** format, lint, typecheck, 184 tests (17 files), production build.
- **CI rehearsal:** on an empty scratch database, `db:deploy` → `db:app-user` → `db:seed` succeeded.
- **Browser:** after a restart on the new login, People, Departments, Locations, the organisation profile save and the audit log worked for the demo administrator. The platform page was refused. Signing out and back in selected the organisation and loaded its roles. No server errors.

## 6. Security review

- **What it protects against:** application mistakes, such as a missing `tenantId` filter, an id from the wrong tenant, or a new query that forgets the context. In each case the database returns nothing, or refuses the write.
- **Least privilege:** the running application can no longer change the schema, truncate tables or read the migration history. The owner account is only for migrations.
- **Context hygiene:** `app.tenant_id` is set per transaction (`set_config(..., true)`), so pooled connections never carry another request's tenant. This is tested.
- **System view:** it is limited to four documented uses, each cross-tenant by nature, and a test fails if the list grows without updating the documentation.
- **Limits:**
  - The bypass and tenant settings are ordinary transaction settings. Code running SQL as the app login could set them itself, so this layer protects against mistakes, not against arbitrary SQL execution. The latter is covered by parameterised queries through Prisma.
  - A separate system login can be added later if a stronger boundary is needed.
  - The owner login bypasses Row-Level Security and must never be the app's `DATABASE_URL`; `db:app-user` refuses that configuration.

## 7. Database migration

`20261215173715_row_level_security`. It adds policies, the two helper functions and the `nexora_app` role with grants and default privileges for future tables. No data changes.

**Every environment, after deploying:** run `npm run db:app-user` with `DATABASE_URL` set to the application login and `DATABASE_ADMIN_URL` set to the owner.

**Existing local checkouts:** follow the upgrade note in the local setup guide.

## 8. Rollback

1. Revert the commit.
2. Point `DATABASE_URL` back at the owner account.
3. In the database:
   - for each protected table, run `ALTER TABLE "<table>" NO FORCE ROW LEVEL SECURITY; ALTER TABLE "<table>" DISABLE ROW LEVEL SECURITY;`, then drop its policies;
   - drop the two functions and the `nexora_app` and `nexora_web` roles;
   - delete the migration row from `_prisma_migrations`.

## 9. Follow-ups

- Every future tenant-owned table needs the same policy in its migration. The coverage test fails until it has one.
- Consider a separate database login for system work when platform features grow.
