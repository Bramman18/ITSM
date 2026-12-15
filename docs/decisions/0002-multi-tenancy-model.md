# ADR-0002: Shared database, tenant-scoped rows

- **Status:** Accepted
- **Date:** 2026-12-15

## Context

Nexora must isolate each customer's data (product description §7.1). Options considered:

| Option                           | Isolation              | Cost / complexity                          |
| -------------------------------- | ---------------------- | ------------------------------------------ |
| Database per tenant              | Strongest              | High: migrations × N, connection pools × N |
| Schema per tenant                | Strong                 | Medium-high: migrations × N                |
| Shared schema, `tenantId` column | Depends on enforcement | Low                                        |

## Decision

Use a shared PostgreSQL schema. Every tenant-owned table has a non-null `tenantId` with a foreign key to `Tenant` and an index that leads with `tenantId`.

Enforcement, in layers:

1. **Application:** all tenant data access goes through module functions that take a tenant context (derived from the authenticated session, never from client input) and always filter by `tenantId`.
2. **Tests:** every module has tenant-isolation tests (user of tenant A cannot read/modify tenant B records).
3. **Database:** PostgreSQL Row-Level Security policies keyed on a per-transaction `app.tenant_id` setting, as defence in depth before the first commercial release.

Status: all three layers are in place. Layers 1 and 2 since CR-0009: every module has cross-tenant tests (`tests/integration/tenant-isolation.test.ts`), and a test checks that tenant pages and actions never take the tenant from input. Layer 3 since CR-0010: the application connects with its own login, which Row-Level Security applies to; cross-tenant work (sign-in, platform administration) uses a documented system view. Details: [tenant isolation](../07-security/tenant-isolation.md).

`Tenant` is the isolation boundary; `Organisation` is a legal entity inside a tenant, so a single customer (or later, an MSP) can hold several.

## Consequences

- Cheap to operate and migrate.
- A missed `tenantId` filter is a data leak, so layers 2 and 3 are mandatory, not optional.
- Very large or regulated customers could later be moved to a dedicated database without changing the data model.
