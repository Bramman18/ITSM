# CR-0021: Checklists for joining, changing job and leaving

| Field        | Value                                      |
| ------------ | ------------------------------------------ |
| Date         | 2026-12-25                                 |
| Type         | Feature                                    |
| Phase        | Phase 6 – Employee and identity management |
| User stories | US-219, US-220, US-221 (new)               |
| Status       | Done                                       |

## 1. Summary

When somebody joins, changes job or leaves, Nexora starts a checklist with tasks for the manager, the people administrators, the IT team and the access team. Everyone sees their own tasks, and each organisation can change the ready-made ones.

## 2. Reason

The last open part of Phase 6, item 1: onboarding, transfer and offboarding workflows. A forgotten laptop or account of somebody who left is a common security problem.

## 3. Scope

- **In scope:** three kinds of checklist; ready-made and own tasks; automatic start on exit and, on request, for new employees; my tasks; notifications; feature switches.
- **Out of scope:** reminders and email (need background jobs); tasks for the employee themself; adding tasks to a running checklist or moving its date; doing the work automatically, such as suspending accounts.

## 4. Changes made

| Area     | Change                                                                                                                                                                                                                                                    |
| -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Database | Migration `checklists`: tables `ChecklistTemplate`, `Checklist`, `ChecklistTask` with Row-Level Security, CHECK constraints and one open checklist per employee and kind.                                                                                 |
| Backend  | New module `checklists` (`rules.ts`, `people.ts`, `service.ts`, `templates.ts`, `queries.ts`). The employees module calls it when somebody is added, leaves or returns. `ableMember` moved to `platform/rbac/members.ts`, because two modules use it now. |
| Features | New options "Joining and leaving checklists" and "Own checklist tasks".                                                                                                                                                                                   |
| UI       | "Checklists" on the Employees page (my tasks, open, ended), the checklist itself, a page to change the tasks, a section on the employee's page, a question when adding an employee, and a link on the home page. `TabLinks` moved to `components/`.       |
| Access   | 3 new pages and 4 new actions in the registry. No new permissions.                                                                                                                                                                                        |
| Tests    | `checklists.test.ts` (18 integration tests), `rules.test.ts` (4).                                                                                                                                                                                         |

## 5. Decisions

- **Teams follow existing permissions** (`employee:manage`, `asset:manage`, `access_request:provision`), so there are no extra roles to maintain. The people are worked out when needed: a new manager sees the open tasks at once.
- **Tasks never disappear.** When nobody in a team can act, they go to the people administrators.
- **Leaving starts by itself, joining is asked, changing job is offered.** Forgetting to start is only dangerous for leaving. Existing staff typed in later should not notify anyone, and a changed job title may be a correction.
- **A checklist only records.** Marking "Suspend the sign-in account" as done does not suspend it. The page of a leaving checklist therefore shows what Nexora still knows to be open.
- **Nobody ticks off tasks about themselves,** as with access requests. An organisation with a single administrator cannot complete a checklist about that person.
- **Running checklists hold copies of the tasks,** so changing the tasks never alters what was agreed.
- **Own tasks are stored as one JSON value per kind.** They are always read and saved together, and checked when read.

## 6. Acceptance criteria and verification

| Story  | How verified                                                                             | Result |
| ------ | ---------------------------------------------------------------------------------------- | ------ |
| US-219 | Integration tests; browser: added an employee with a checklist, then marked them as left | Pass   |
| US-220 | Integration tests with seven roles; browser: done and not needed, as administrator       | Pass   |
| US-221 | Unit and integration tests; browser: added a task, with a wrong entry first              | Pass   |

**Checks:** format, lint, typecheck, 415 unit and integration tests, production build. The data of the browser test was deleted afterwards. The browser test used the administrator only; what managers and the IT team see is covered by the integration tests.

## 7. Security review

- Every page and action checks its permission; who may see a checklist or change a task is checked per checklist on the server. Others get "not found", so nobody learns that a colleague will leave. People administrators see all, their own included.
- Everything is looked up within the organisation; Row-Level Security applies as well.
- Changes run under the tenant lock and are audited. A stale click never overwrites a newer change.

## 8. Database migration

`20261225150000_checklists`. Apply with `npm run db:deploy`. Adds the two options to tenants with employee records.

## 9. Rollback

Revert the commit; drop the three tables and four enum types; delete the `employees.checklists` and `employees.own_checklists` rows from `TenantFeature` and the migration's row from `_prisma_migrations`. Checklists are lost; employees and the audit log stay.

## 10. Follow-ups

- Reminders for overdue tasks and email, once background jobs exist (with those of access reviews).
- Adding a task to one checklist and moving its date, if customers ask for it.
- Phase 7: equipment tasks can show the assets the employee has.
