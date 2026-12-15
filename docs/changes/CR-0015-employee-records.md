# CR-0015: Employee records

| Field        | Value                                        |
| ------------ | -------------------------------------------- |
| Date         | 2026-12-16                                   |
| Type         | Feature                                      |
| Phase        | Phase 6 – Employee and identity management   |
| User stories | US-201, US-202, US-203, US-204, US-205 (new) |
| Status       | Done                                         |

## 1. Summary

Phase 6 starts with employee records: the organisation's list of staff.

Administrators can:

- add and edit employees: employee ID, name, work email, job title, employment type, department, location, manager, status, and start and exit dates;
- find them by search and filters;
- record who reports to whom.

People can be marked "On leave" or "Left" (with an exit date). Records are never deleted, and every change shows in the employee's history and the audit log.

Employees are separate from sign-in accounts ("People"): most employees will never sign in to Nexora.

## 2. Reason

This is the first item in the Phase 6 development order: employee management, then departments, then employee-manager relationships. Later Phase 6 features need to know who works in the organisation and who their manager is:

- access requests;
- manager approvals;
- access reviews.

## 3. Scope

**In scope**

- The Employee table, with database rules and Row-Level Security.
- The employees module.
- The list, add and detail/edit screens.
- Reporting lines, with loop protection.
- Status and exit, blocked while the person still has reports.
- Blocking the removal of departments and locations that employees use.
- Six demo employees in the local seed.

**Out of scope (later)**

- Onboarding, transfer and offboarding workflows.
- CSV import.
- Linking an employee to their sign-in account (self-service).
- An org chart.
- Deletion for data-protection requests.
- Asset allocation and access mapping (Phases 6–7).

## 4. Changes made

| Area          | Change                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Database      | Migration `employees`: table `Employee` and enums `EmploymentType` and `EmployeeStatus`. Employee ID and work email are unique per tenant. Indexes on name, department, location and manager. **CHECK constraints:** an exit date exactly when the status is Exited; exit date not before start date; nobody is their own manager; work email in lower case. Department, location and manager references are `NO ACTION`, so a record in use cannot be deleted. Forced Row-Level Security with the standard `tenant_isolation` policy.                                                                                              |
| Backend       | New module `src/modules/employees`: `createEmployee`, `updateEmployee`, `listEmployees` (word search, status and department filters, 50 per page), `getEmployee` (with direct reports and history), `managerOptions` and `employeeNames`. Changes lock the tenant row, so loop and reports checks hold when two administrators save at once. Audit events: `employee.created`, and `employee.updated` (changed fields only). Department and location removal now refuses with `has_employees` and the number of employees. The change-history helper moved to `platform/audit/query.ts` (`entityHistory`) so both modules share it. |
| UI            | "Employees" in the main navigation (needs `employee:read`). `/app/employees` has search, status and department filters kept in the address, the table and paging. `/app/employees/new` and `/app/employees/[id]` share one form, grouped as Person / Job / Employment. The detail page shows direct reports and the change history, with names instead of ids. Shared record pieces (details grid, history list) moved from the organisation folder to `src/components/record-view.tsx`. Text fields support `type="date"` and `type="email"`. The audit log has labels and links for employee events.                              |
| Access        | Pages: `/app/employees` and `/app/employees/[id]` need `employee:read`; `/app/employees/new` needs `employee:manage`. The `employees.save` action needs `employee:manage`. Today `employee:manage` belongs to the Organisation Administrator only. Reading is allowed for IT, IAM and security staff, managers and auditors (existing catalogue, unchanged).                                                                                                                                                                                                                                                                        |
| Seed          | Six fictional ABC Technologies employees with reporting lines (`@abc-technologies.test` addresses).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| Tests         | `tests/integration/employees.test.ts` (11 tests). The access matrix and Row-Level Security coverage pick up the new pages, action and table automatically.                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| Documentation | EPIC-02 (new) with US-201 to US-205; requirements index; US-104 note; schema overview; tenant isolation; code structure guide; `src/modules/README.md`; route access matrix (regenerated); progress tracker (Phase 6 table); README; CHANGELOG.                                                                                                                                                                                                                                                                                                                                                                                     |

No new dependencies or services.

## 5. Acceptance criteria and verification

| Story  | Criterion                                             | How verified                                                                                                                 | Result |
| ------ | ----------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- | ------ |
| US-201 | 1 Add with all fields; ID and email unique            | Integration tests (case-insensitive ID, lower-cased email; another organisation may reuse them); browser: added an employee  | Pass   |
| US-201 | 2 Edit every field; unknown fields ignored            | Integration test (an extra field is not stored or audited); browser: edited the job title                                    | Pass   |
| US-201 | 3 References must be in my organisation               | Integration test: department, location and manager from elsewhere are refused                                                | Pass   |
| US-201 | 4 Audited with before and after; history              | Integration test (only changed fields recorded); browser: history showed "Job title: Temp role → Temp role (edited)"         | Pass   |
| US-201 | 5 Row-Level Security                                  | Integration test (another tenant cannot read or update); coverage test                                                       | Pass   |
| US-202 | 1–4 List, search, filters, exited hidden, detail page | Integration test (multi-word search across fields, status and department filters); browser: "meera analyst" found one person | Pass   |
| US-203 | 1 Status and exit date agree                          | Integration tests (service rules and database CHECKs)                                                                        | Pass   |
| US-203 | 2 A manager with reports cannot leave; count shown    | Integration test (counts active and on-leave reports only); browser: "2 people report to this employee…"                     | Pass   |
| US-203 | 3, 4 Never deleted; audited                           | No delete operation exists; status changes go through the same audited update                                                | Pass   |
| US-204 | 1–3 Manager rules, no loops, reports listed           | Integration tests (self, loop, exited manager); browser: making Asha report to Meera was refused as a loop                   | Pass   |
| US-205 | 1–2 Department or location in use cannot be removed   | Integration test (refused with count 1)                                                                                      | Pass   |

**Checks:** format, lint, typecheck, 253 tests (23 files), production build.

**Browser:** I added and edited a temporary employee, then deleted it and its audit entries locally.

## 6. Security review

- **Isolation:** Row-Level Security is forced on the table. Every query also filters by tenant, and referenced departments, locations and managers are checked to be in the same tenant before saving.
- **Authorisation:** pages and the action are registered in the access registry and checked on the server. Only `employee:manage` can change records.
- **Integrity:** the database enforces the status and exit-date rules and blocks deleting records still in use. Reporting-loop and exit checks run under a tenant-row lock.
- **Personal data:** only work contact details are stored; no personal address, date of birth or ID documents. Search terms are not logged. Demo data is fictional and local only.

## 7. Database migration

`20261215182111_employees`: creates the table, enums, indexes, foreign keys, CHECK constraints and the Row-Level Security policy. No changes to existing data. Apply with `npm run db:deploy`. The app role's access comes from the default privileges set in CR-0010.

## 8. Rollback

Revert the commit, then drop the table and enums:

```sql
DROP TABLE "Employee";
DROP TYPE "EmploymentType";
DROP TYPE "EmployeeStatus";
```

Then delete the migration row from `_prisma_migrations`.

## 9. Follow-ups

- Phase 6: the application catalogue, ownership and access requests, with manager approvals that use the reporting lines added here.
- Employee onboarding, transfer and offboarding workflows; CSV import of staff lists; linking employees to sign-in accounts.
