# CR-0024: Software licences

| Field        | Value                         |
| ------------ | ----------------------------- |
| Date         | 2026-12-26                    |
| Type         | Feature                       |
| Phase        | Phase 7 – IT asset management |
| User stories | US-307, US-308, US-309 (new)  |
| Status       | Done                          |

## 1. Summary

IT administrators record the software licences of an application, who uses them and when they end. Nexora shows when more is used than bought, when people who left still have one, and who has access without a licence.

## 2. Reason

Unused and missing licences both cost money, and renewals are easily forgotten.

## 3. Scope

- **In scope:** licences, seats per employee, comparison with recorded access, two feature switches.
- **Out of scope:** licence keys, finding installed software automatically, reminders before the end (needs background jobs), importing licences from a file.

## 4. Changes made

| Area     | Change                                                                                                                              |
| -------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| Database | Migration `licences`: tables `Licence` and `LicenceAssignment` with Row-Level Security; one open assignment per person and licence. |
| Backend  | New module `licences`. Form fields shared with assets moved to `platform/fields.ts`.                                                |
| Features | Options "Software licences" (needs the application catalogue) and "Licences per employee" (needs employee records).                 |
| UI       | "Software licences" on the Assets page; licences on application and employee pages and on leaving checklists.                       |
| Access   | 3 new pages (`asset:read`, adding needs `asset:manage`) and 4 new actions (`asset:manage`).                                         |
| Tests    | `licences.test.ts` (9 integration tests) and `fields.test.ts` (3 unit tests).                                                       |

## 5. Decisions

- **A licence belongs to an application,** so it can be compared with who has access.
- **More people than seats is allowed, with a warning.** Refusing it would hide the real situation.
- **Taking back is done by a person,** also when somebody leaves: the seat has to be freed at the supplier too.
- **Licences are part of the Assets area** and use its permissions.

## 6. Acceptance criteria and verification

| Story  | How verified                                                                                                                     | Result |
| ------ | -------------------------------------------------------------------------------------------------------------------------------- | ------ |
| US-307 | Unit and integration tests; browser: added a licence                                                                             | Pass   |
| US-308 | Integration tests; browser: warning with more people than seats, employee page. Taking back was tested by integration tests only | Pass   |
| US-309 | Integration tests; browser: gave a licence to everybody with access                                                              | Pass   |

**Checks:** format, lint, typecheck, 478 unit and integration tests, production build. The data of the browser test was deleted afterwards.

## 7. Security review

- Every page and action checks its permission; services check the feature switch and look up records within the organisation only.
- Row-Level Security on both tables, tested from another organisation.
- No licence keys are stored.

## 8. Database migration

`20261226180000_licences`. Apply with `npm run db:deploy`.

## 9. Rollback

Revert the commit; drop both tables and the type `LicenceType`, delete the `assets.licences` and `assets.licence_people` rows from `TenantFeature` and the migration's row from `_prisma_migrations`. Recorded licences are lost.

## 10. Follow-ups

- Reminders before a licence ends, once background jobs exist.
- Asset and licence reports (the rest of Phase 7).
