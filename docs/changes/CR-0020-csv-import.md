# CR-0020: CSV import of employees and existing access

| Field        | Value                                      |
| ------------ | ------------------------------------------ |
| Date         | 2026-12-25                                 |
| Type         | Feature                                    |
| Phase        | Phase 6 – Employee and identity management |
| User stories | US-217, US-218 (new)                       |
| Status       | Done                                       |

## 1. Summary

Administrators can load employees, and the access people had before Nexora, from CSV files. A file is checked first; every problem is shown with its row and column, and either all rows are saved or none.

## 2. Reason

Open parts of Phase 6 items 1 (CSV import) and 12 (access people had before Nexora). Without them a new customer has to type every employee, and access reviews miss all earlier access.

## 3. Scope

- **In scope:** adding employees with department, location and manager; adding missing departments and locations; recording existing access; example files; feature switches.
- **Out of scope:** changing existing employees by import; Excel (`.xlsx`) files; importing applications; regular synchronisation with an HR system (integrations, later phases).

## 4. Changes made

| Area     | Change                                                                                                                                                                                                                                                                                               |
| -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Database | Migration `csv_import`: `AccessRequest.preexisting`, with a CHECK that it is only used for access, never for a request.                                                                                                                                                                              |
| Backend  | `platform/import/`: `csv.ts` (reading files, headings, dates) and `form.ts`. `employees/import.ts`, `access-requests/import.ts`. The rules for employee fields moved from the form's action to `employees/fields.ts`, so form and import share them. `writeAudits` writes many audit events at once. |
| Features | New options "Employee import" and "Existing access import".                                                                                                                                                                                                                                          |
| UI       | "Import" on the Employees page and "Import existing access" under "Give and remove access", with a shared `ImportForm`. Existing access has its own badge instead of "Approved".                                                                                                                     |
| Access   | 2 new pages and 2 new actions in the registry.                                                                                                                                                                                                                                                       |
| Tests    | `imports.test.ts` (10 integration tests), `csv.test.ts` (6).                                                                                                                                                                                                                                         |

No new dependencies: the CSV reader is about 60 lines, and the browser reads the file.

## 5. Decisions

- **All or nothing.** A half-imported file is hard to correct. The text can be corrected on the page and checked again.
- **Existing employees are skipped, never changed.** Importing twice is harmless, and an old file cannot overwrite newer data.
- **Dates are never guessed.** 03/04/2024 means different days in different countries, so the person says which format the file uses. Year-first dates are always understood.
- **The file is not stored.** It is sent as text for the check and again for the import, which checks everything again.
- **At most 2,000 rows and 800 KB a file,** so the import stays within the 1 MB limit of server actions and finishes in seconds.
- **Existing access is not shown as approved,** because nobody approved it in Nexora.
- **An administrator may record their own existing access.** Leaving it out would hide it. It is marked in the audit log, and only others can confirm it in a review.

## 6. Acceptance criteria and verification

| Story  | How verified                                                                                                                                                                                                                | Result |
| ------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| US-217 | Unit and integration tests, including a file with 2,000 rows; browser: a semicolon-separated file in Windows encoding with problems, corrected and imported. This found that the date format was reset after a check; fixed | Pass   |
| US-218 | Integration tests; browser: two records imported and opened                                                                                                                                                                 | Pass   |

**Checks:** format, lint, typecheck, 382 unit and integration tests, production build. The data imported in the browser test was deleted afterwards. The example file download was not opened in Excel.

## 7. Security review

- Pages and actions need `employee:manage`, or `access_request:approve` and `access_request:provision`. Adding departments and locations also needs `organisation:manage`, checked on the server.
- Employees, managers, departments and applications are looked up only within the organisation; Row-Level Security applies as well.
- Size and row limits are checked on the server. Values are stored and shown as text; Nexora never evaluates formulas in a file.
- Every added record is audited.

## 8. Database migration

`20261225120000_csv_import`. Apply with `npm run db:deploy`. Adds the two options to tenants that have the features they belong to.

## 9. Rollback

Revert the commit; drop `AccessRequest.preexisting`; delete the `employees.import` and `access_requests.import` rows from `TenantFeature` and the migration's row from `_prisma_migrations`. Without the column, imported access looks approved, so delete those records first if that matters. Imported employees stay.

## 10. Follow-ups

- Onboarding, transfer and offboarding workflows (Phase 6, item 1).
- Changing existing employees by import, if customers ask for it.
- Importing the application catalogue.
