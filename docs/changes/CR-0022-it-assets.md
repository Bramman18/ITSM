# CR-0022: Register of IT equipment

| Field        | Value                           |
| ------------ | ------------------------------- |
| Date         | 2026-12-26                      |
| Type         | Feature                         |
| Phase        | Phase 7 – IT asset management   |
| User stories | US-301 to US-305 (new, EPIC-03) |
| Status       | Done                            |

## 1. Summary

Customers record their laptops, phones, servers and other equipment, hand it to employees, take it back, and follow repairs, losses and warranties. Employees see what is recorded as theirs.

## 2. Reason

First part of Phase 7. The MVP needs "IT assets can be registered and assigned", and leaving checklists could not show which equipment must be collected.

## 3. Scope

- **In scope:** register with search and filters; hand-over and return with history; status; purchase and warranty; own equipment; equipment on the employee's page and the leaving checklist; feature switches.
- **Out of scope:** import from CSV; software and licences; reports; own categories; automatic discovery; reminders before a warranty ends; depreciation.

## 4. Changes made

| Area     | Change                                                                                                                                                                                                                |
| -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Database | Migration `assets`: tables `Asset` and `AssetAssignment` with Row-Level Security, unique tag and serial number whatever the case, one holder per asset, and CHECK constraints.                                        |
| Backend  | New module `assets` (`rules.ts`, `fields.ts`, `service.ts`, `queries.ts`). Departments and locations with equipment cannot be removed. Date helpers moved to `platform/dates.ts`, because three modules use them now. |
| Features | New feature "IT assets" with options "Equipment per employee", "Own equipment" and "Purchase and warranty".                                                                                                           |
| UI       | "Assets" in the menu: list, add, asset page. Equipment on the home page, the employee's page and leaving checklists. Notes are shown in the history.                                                                  |
| Access   | 3 new pages and 3 new actions in the registry. The permissions `asset:read` and `asset:manage` existed and are used now.                                                                                              |
| Fixes    | Dates that do not exist, such as 30 February, were accepted for employees and stored as another day; they are refused now. Form labels point to the right field when a page has two forms with the same field.        |
| Tests    | `assets.test.ts` (16 integration tests), `fields.test.ts` (5).                                                                                                                                                        |

## 5. Decisions

- **Who has an asset is one fact, stored once:** the assignment without an end date. The database allows only one per asset.
- **No deleting.** A mistake is corrected or retired, so the history stays complete.
- **Leaving is not blocked by equipment.** It is often collected after the last day; the checklist, the employee's page and a filter show it instead.
- **Fixed categories.** Own categories come if customers ask for them; "Other" covers the rest.
- **Costs are stored as exact amounts with a currency.** Nothing is added up or converted.
- **Everybody with `asset:read` sees the whole register,** as with employees. That includes managers, and the costs.

## 6. Acceptance criteria and verification

| Story  | How verified                                                                  | Result |
| ------ | ----------------------------------------------------------------------------- | ------ |
| US-301 | Unit and integration tests; browser: added an asset, with a wrong entry first | Pass   |
| US-302 | Integration tests, two people at once included; browser: handed a laptop over | Pass   |
| US-303 | Integration tests; browser: reported it lost, first without a reason          | Pass   |
| US-304 | Unit and integration tests; browser: cost and currency only                   | Pass   |
| US-305 | Integration tests; browser: home page and notification as the employee        | Pass   |

**Checks:** format, lint, typecheck, 446 unit and integration tests, production build. The data of the browser test was deleted afterwards.

## 7. Security review

- Every page and action checks its permission. A person's own equipment is found through their account, never through an id from the browser.
- Everything is looked up within the organisation; Row-Level Security applies as well.
- Changes run under the tenant lock and are audited. A stale click never overwrites a newer change.

## 8. Database migration

`20261226100000_assets`. Apply with `npm run db:deploy`. Existing tenants receive the feature; the options about employees only with employee records.

## 9. Rollback

Revert the commit; drop the tables `AssetAssignment` and `Asset` and the types `AssetStatus` and `AssetCategory`; delete the rows `assets` and `assets.*` from `TenantFeature` and the migration's row from `_prisma_migrations`. The register is lost; employees and the audit log stay.

## 10. Follow-ups

- Import of existing equipment from CSV, with who has it.
- Software and licences, then reports (the rest of Phase 7).
- Reminders before a warranty ends, once background jobs exist.
- "Today" is the day in UTC. In the early morning in India it is still yesterday; use the organisation's time zone.
