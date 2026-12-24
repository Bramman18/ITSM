# CR-0017: Features and options per customer

| Field        | Value                                                                              |
| ------------ | ---------------------------------------------------------------------------------- |
| Date         | 2026-12-24                                                                         |
| Type         | Feature                                                                            |
| Phase        | Phase 5 – Platform foundation (feature entitlements brought forward from Phase 16) |
| User stories | US-122, US-123 (new)                                                               |
| Status       | Done                                                                               |

## 1. Summary

The platform super administrator can now choose which features each customer (tenant) has, and which options inside each feature. When something is off, nobody at that customer can see or use it, whatever their role. Nothing they recorded is deleted.

| Feature               | Options                                     |
| --------------------- | ------------------------------------------- |
| Employee records      | Managers and reporting lines                |
| Application catalogue | Application owners (needs Employee records) |

People, roles, organisation, notifications and the audit log are always included.

## 2. Reason

The product owner asked for this on 2026-12-24: customers will ask for specific features, and sometimes only some options within one. Payment is not needed yet. Building the switches now means every later module is made with its switch from the start.

## 3. Scope

- **In scope:** the feature catalogue; the `TenantFeature` table; enforcement in access checks, services and screens; the Features panel on a tenant's page; audit and history.
- **Out of scope:** plans, prices, invoices and payment (Phase 16); showing customers what they could buy; choosing features while creating a tenant (new tenants start with everything, then switch off on their page).

## 4. Changes made

| Area          | Change                                                                                                                                                                                                                                                                                                                                                                                   |
| ------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Database      | Migration `tenant_features`: table `TenantFeature` (tenant, key). Existing tenants receive all current switches. Forced Row-Level Security: a tenant can read its own rows; adding, changing and deleting need the system view.                                                                                                                                                          |
| Backend       | New module `platform/features` (`catalogue.ts`, `service.ts`). `getTenantAccess` leaves out permissions of features that are off. `setTenantFeatures` in `tenants/service.ts` validates, locks the tenant, saves and audits `platform.tenant_features_changed`. The employees and applications services hide and protect managers and owners when those options are off, in history too. |
| UI            | Features panel on `/app/platform/tenants/[id]`: options are greyed out until what they need is on, and switching off asks for confirmation. Employee and application pages hide the columns, fields, filters and sections of options that are off.                                                                                                                                       |
| Access        | New action `tenants.setFeatures`, platform administrators only.                                                                                                                                                                                                                                                                                                                          |
| Seed          | A new demo tenant starts with every feature.                                                                                                                                                                                                                                                                                                                                             |
| Tests         | `tests/integration/tenant-features.test.ts` (6 tests), `features/catalogue.test.ts` (4 tests), and an access-matrix case with every feature off for every role.                                                                                                                                                                                                                          |
| Documentation | ADR-0005; US-122 and US-123; schema overview; tenant isolation; route access matrix; code structure guide; tracker; README; CHANGELOG.                                                                                                                                                                                                                                                   |

No new dependencies or services.

## 5. Acceptance criteria and verification

| Story  | Criterion                                                         | How verified                                                                                                                                                | Result |
| ------ | ----------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| US-122 | 1 Switches listed                                                 | Browser                                                                                                                                                     | Pass   |
| US-122 | 2 Off for everyone, whatever the role                             | Access-matrix test: all employee and application pages and actions, all seven roles; browser: menu item gone and "not found" for the tenant's administrator | Pass   |
| US-122 | 3 Nothing deleted                                                 | Integration tests switch off and on again                                                                                                                   | Pass   |
| US-122 | 4 Only platform administrators; not by the tenant in the database | Access matrix; integration test for insert, update and delete                                                                                               | Pass   |
| US-122 | 5 Audited, in history                                             | Integration test; browser                                                                                                                                   | Pass   |
| US-122 | 6 Starting state                                                  | Integration test for new tenants; existing tenants checked in the local database                                                                            | Pass   |
| US-123 | 1–2 Options and what they need                                    | Unit and integration tests; browser: greyed out with "Needs Employee records"                                                                               | Pass   |
| US-123 | 3 Hidden, not sent, not changed, kept                             | Integration tests; browser for application owners. Hidden manager fields on the employee screens were not opened in the browser                             | Pass   |
| US-123 | 4 Hidden rules block nobody                                       | Integration tests                                                                                                                                           | Pass   |

**Checks:** format, lint, typecheck, 291 unit and integration tests, production build. The temporary super administrator used in the browser was deleted afterwards, and the demo tenant's switches were restored.

## 6. Security review

- A tenant administrator cannot obtain a feature: roles do not contain switches, the action is for platform administrators, and Row-Level Security refuses tenant writes.
- The server enforces the switches; hiding menu items and fields is only for clarity.
- The tenant's own audit log keeps entries about features that are now off. This is intended: the audit trail stays complete.

## 7. Database migration

`20261224075547_tenant_features`. Apply with `npm run db:deploy`. Existing tenants keep everything they have.

## 8. Rollback

Revert the commit, then `DROP TABLE "TenantFeature";` and delete the migration row from `_prisma_migrations`. Every tenant then has every feature again.

## 9. Follow-ups

- Every new module adds its switches to the catalogue (code structure guide, "Adding a feature").
- With Employee records off, a department or location still used by stored employees cannot be removed, and the administrator cannot see why beyond the message. Switch the feature on to move them.
- Phase 16: plans as named sets of switches, prices and payment.
