# CR-0023: Import of existing equipment

| Field        | Value                         |
| ------------ | ----------------------------- |
| Date         | 2026-12-26                    |
| Type         | Feature                       |
| Phase        | Phase 7 – IT asset management |
| User stories | US-306 (new)                  |
| Status       | Done                          |

## 1. Summary

IT administrators load the equipment they already have, with who has it, from a CSV file. It works like the import of employees: checked first, then saved completely or not at all.

## 2. Reason

Customers usually keep this list in Excel. Without an import they would have to type every laptop before the register is useful.

## 3. Scope

- **In scope:** the import page, checks, example file, feature switch.
- **Out of scope:** changing existing assets by import; the history of who had equipment before; Excel files without saving them as CSV; automatic discovery.

## 4. Changes made

| Area     | Change                                                                                                                                                                                 |
| -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Database | Migration `asset_import`: gives the option to tenants with IT assets. No new tables.                                                                                                   |
| Backend  | `assets/import.ts` and `import-columns.ts`. Finding and adding departments and locations moved out of the employee import to `platform/import/places.ts`, because both imports use it. |
| Features | New option "Equipment import".                                                                                                                                                         |
| UI       | "Import" on the Assets page.                                                                                                                                                           |
| Access   | 1 new page and 1 new action, both `asset:manage`.                                                                                                                                      |
| Tests    | `asset-import.test.ts` (5 integration tests, one with 2,000 rows).                                                                                                                     |

## 5. Decisions

- **The file describes how things are,** so equipment may be with somebody who has left. The register then shows it under "With people who left".
- **Employees by ID or work email.** Many lists have only the email. Names are not accepted, because two people can share one.
- **Amounts such as "1,250.00" and "1,25,000" are read;** "12,50" is refused, because it could mean 12.50 or a typing mistake.
- **Nobody is notified:** they had the equipment already.

## 6. Acceptance criteria and verification

| Story  | How verified                                                                 | Result |
| ------ | ---------------------------------------------------------------------------- | ------ |
| US-306 | Integration tests; browser: rows with two mistakes, corrected, then imported | Pass   |

**Checks:** format, lint, typecheck, 455 unit and integration tests, production build. The data of the browser test was deleted afterwards. The rows were pasted in the browser; choosing a file uses the same form as the other imports.

## 7. Security review

- Page and action check `asset:manage`; adding departments and locations also needs `organisation:manage`, checked on the server.
- Employees, tags and serial numbers are looked up within the organisation only; Row-Level Security applies as well.
- Size and number of rows are limited. The file itself is not stored.

## 8. Database migration

`20261226140000_asset_import`. Apply with `npm run db:deploy`.

## 9. Rollback

Revert the commit; delete the `assets.import` rows from `TenantFeature` and the migration's row from `_prisma_migrations`. Imported assets stay.

## 10. Follow-ups

- Changing existing assets by import, if customers ask for it.
- Software and licences, then reports (the rest of Phase 7).
