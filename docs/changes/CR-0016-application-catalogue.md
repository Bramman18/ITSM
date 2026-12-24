# CR-0016: Application catalogue and owners

| Field        | Value                                      |
| ------------ | ------------------------------------------ |
| Date         | 2026-12-24                                 |
| Type         | Feature                                    |
| Phase        | Phase 6 – Employee and identity management |
| User stories | US-206, US-207, US-208 (new)               |
| Status       | Done                                       |

## 1. Summary

Organisations can now record the applications they use, and who is responsible for each one. Each application has a name, description, category, vendor, web address, criticality, status, owner and optional backup owner.

Everyone who signs in can browse the catalogue. IAM and organisation administrators maintain it. Someone who is responsible for active applications cannot be marked as left until those have a new owner.

## 2. Reason

These are items 4 and 5 of the Phase 6 development order. Access requests come next, and they need a list of applications to choose from and an owner who can approve.

## 3. Scope

- **In scope:** the Application table with database rules and Row-Level Security; the applications module; list, add and detail/edit screens; owner rules on applications and employees; five demo applications in the local seed; a fix to editing employees who have left (section 4).
- **Out of scope (next in Phase 6):** access policies (who may request, which approvals), access requests, approvals, provisioning. Owners are employee records, so approving in Nexora also needs employees linked to their sign-in accounts, which comes with access requests.

## 4. Changes made

| Area          | Change                                                                                                                                                                                                                                                                                                                                                                                         |
| ------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Database      | Migration `applications`: table `Application` and enums `ApplicationCategory`, `ApplicationCriticality` and `ApplicationStatus`. The name is unique per tenant. **CHECK constraints:** a backup needs an owner and must be someone else; the web address must be http(s). Owner references are `NO ACTION`. Forced Row-Level Security with the standard `tenant_isolation` policy.             |
| Backend       | New module `src/modules/applications`: `createApplication`, `updateApplication`, `listApplications`, `getApplication`, `applicationHistory` and `applicationsOwnedBy`. Audit events `application.created` and `application.updated` (changed fields only). Changes lock the tenant row, as employee changes do. Marking an employee as left is refused with `owns_applications` and the count. |
| Fix           | Correcting the record of someone who has left was refused when their manager had also left, and the form dropped the manager's name. Such records now keep the manager they had. `managerOptions` became `employeeOptions` and always includes the current value.                                                                                                                              |
| UI            | "Applications" in the main navigation. `/app/applications` (search; category, status and "No owner" filters), `/app/applications/new` and `/app/applications/[id]`. The employee page lists the applications a person is responsible for. Audit log labels and links. Text fields support `type="url"`.                                                                                        |
| Access        | Pages need `application:read` (add: `application:manage`); the `applications.save` action needs `application:manage`. The role catalogue is unchanged.                                                                                                                                                                                                                                         |
| Tests         | `tests/integration/applications.test.ts` (8 tests) and `applications/service.test.ts` (web address safety, 10 cases). The access matrix and Row-Level Security coverage include the new pages, action and table.                                                                                                                                                                               |
| Documentation | EPIC-02 stories; schema overview; tenant isolation; code structure; route access matrix (regenerated); tracker; README; CHANGELOG.                                                                                                                                                                                                                                                             |

No new dependencies or services.

## 5. Acceptance criteria and verification

| Story  | Criterion                                          | How verified                                                                                                                                    | Result |
| ------ | -------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| US-206 | 1 Add with all fields; unique name                 | Integration tests; browser: "github" refused because "GitHub" exists, then an application was added                                             | Pass   |
| US-206 | 2 Edit; unknown fields ignored; web addresses only | Integration and unit tests, including the database rule                                                                                         | Pass   |
| US-206 | 3 Retired, never deleted, can be reactivated       | Integration test for retiring; no delete operation exists; reactivating is the same update, tested for the refused case only                    | Pass   |
| US-206 | 4 Audited; history only for managers and auditors  | Integration test (changed fields only); browser: history shown to the administrator. The restriction for other roles was checked by code review | Pass   |
| US-206 | 5 Row-Level Security                               | Integration test and coverage test                                                                                                              | Pass   |
| US-207 | 1–2 List, search and filters                       | Integration test; browser: list and "No owner" filter. Paging was not exercised (more than 50 entries needed)                                   | Pass   |
| US-207 | 3 Employee links only with `employee:read`         | Code review; the employee pages themselves are guarded and tested                                                                               | Pass   |
| US-208 | 1–2 Owner rules                                    | Integration test, including the database rule                                                                                                   | Pass   |
| US-208 | 3 An owner cannot leave                            | Integration test; browser: "This employee is responsible for 2 active applications…"                                                            | Pass   |
| US-208 | 4 No-owner marker; list on the employee page       | Browser                                                                                                                                         | Pass   |

**Checks:** format, lint, typecheck, 279 tests, production build. The temporary browser-test application was deleted afterwards.

## 6. Security review

- **Isolation:** Row-Level Security is forced, every query also filters by tenant, and owners must belong to the same tenant.
- **Unsafe links:** the web address is shown as a link to every employee, so only http(s) is accepted, in the service and in the database. Links open with `noopener noreferrer`.
- **Disclosure:** all signed-in roles with `application:read` see names, owners and criticality. The change history, which contains administrators' email addresses, is limited to `application:manage` or `audit:read`.

## 7. Database migration

`20261224074208_applications`: creates the table, enums, indexes, foreign keys, CHECK constraints and policy. Existing data is unchanged. Apply with `npm run db:deploy`.

## 8. Rollback

Revert the commit, then:

```sql
DROP TABLE "Application";
DROP TYPE "ApplicationCategory";
DROP TYPE "ApplicationCriticality";
DROP TYPE "ApplicationStatus";
```

Then delete the migration row from `_prisma_migrations`.

## 9. Follow-ups

- Link employees to their sign-in accounts, then access policies, requests and approvals.
