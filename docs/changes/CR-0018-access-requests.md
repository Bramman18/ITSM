# CR-0018: Access requests and approvals

| Field        | Value                                        |
| ------------ | -------------------------------------------- |
| Date         | 2026-12-24                                   |
| Type         | Feature                                      |
| Phase        | Phase 6 – Employee and identity management   |
| User stories | US-209, US-210, US-211, US-212, US-213 (new) |
| Status       | Done                                         |

## 1. Summary

Employees can ask for access to an application. Their manager and the application's owner approve, and IT records when access is given and when it is removed. To make this possible, an employee record can now be linked to the person's sign-in account.

## 2. Reason

Master plan Phase 6, items 6 to 12. The phase deliverable is "Employees can request application access and authorised managers or application owners can approve requests", with provisioning tracked separately from approval.

## 3. Scope

- **In scope:** account links; an access policy per application; requests, approvals, rejection and cancellation; recording access given and removed; closing requests when someone leaves; notifications; feature switches.
- **Out of scope:** creating accounts in the applications automatically (integrations, later phases); access that expires; requesting for somebody else; email notifications; recording access that existed before Nexora; periodic access reviews (next).

## 4. Changes made

| Area     | Change                                                                                                                                                                                                                                                                                                                                                             |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Database | Migration `access_requests`: tables `AccessRequest` and `AccessApproval` with forced Row-Level Security; `Employee.membershipId`; `Application.requestable`, `managerApproval`, `ownerApproval`. A partial unique index allows one open request or access per employee and application. CHECKs: access only after approval, somebody's turn exactly while pending. |
| Backend  | New module `access-requests`: `rules.ts` (which approvals), `people.ts` (who may decide), `service.ts` (changes), `queries.ts` (reading). New `employees/accounts.ts`. Marking an employee as left closes their open requests.                                                                                                                                     |
| Features | New feature "Access requests" with the options "Manager approval" and "Application owner approval". Switches can now require several others, including options.                                                                                                                                                                                                    |
| UI       | Requests area: My requests, To approve, Give and remove access, and a page per request. "Request access" and "Access policy" on an application. "Sign-in account" on an employee, and a button on the Employees page that links matching emails. Slightly tighter main menu so all items fit.                                                                      |
| Access   | 5 new pages and 8 new actions in the registry.                                                                                                                                                                                                                                                                                                                     |
| Seed     | Three demo employees can sign in (local development only).                                                                                                                                                                                                                                                                                                         |
| Tests    | `access-requests.test.ts` (16 integration tests), `rules.test.ts` (3), more catalogue tests; the access matrix covers the new pages and actions.                                                                                                                                                                                                                   |

No new dependencies or services.

## 5. Decisions

- **Who decides is worked out at the moment of deciding**, from the current manager, owners, roles and memberships. Nothing gets stuck with someone who changed jobs.
- **A person always decides.** If a policy or the tenant's features leave no approval, or nobody can decide a step, it goes to an access administrator (someone with both `access_request:approve` and `access_request:provision`).
- **Being the manager or owner is not enough:** the person's role must include `access_request:approve`, as the RBAC matrix says. An owner with only the Employee role cannot approve.
- **Manager and owner the same person:** one decision covers both steps and both are recorded.
- **Switched on for existing tenants** that already have employees and applications, as the product is not sold yet. ADR-0005 says later features normally start off.

## 6. Acceptance criteria and verification

| Story                                   | How verified                                                                                               | Result |
| --------------------------------------- | ---------------------------------------------------------------------------------------------------------- | ------ |
| US-209 1–4                              | Integration tests; browser: unlink, matching notice, link button                                           | Pass   |
| US-209 5 (warning for someone who left) | Browser, with a demo employee temporarily marked as left                                                   | Pass   |
| US-210                                  | Unit and integration tests; browser: policy changed twice, shown in history                                | Pass   |
| US-211                                  | Integration tests, including two requests at once and other people's requests; browser as an employee      | Pass   |
| US-212                                  | Integration tests; browser: rejection without comment refused, manager approval, administrator stepping in | Pass   |
| US-213                                  | Integration tests; browser: access given. Removal and leavers by integration tests only                    | Pass   |

**Checks:** format, lint, typecheck, 330 unit and integration tests, production build. The request made in the browser test was deleted afterwards.

## 7. Security review

- Nobody can decide on their own request, administrators included. The check uses both the linked account and the account that sent the request.
- A request is "not found" to anyone who is not the employee, a current or past decider, or someone who gives access.
- The form sends the step the person saw, so a repeated click cannot approve the next step.
- Account links decide who approves, so linking needs both `employee:manage` and `user:manage`, and is never automatic.
- Every step is audited. Comments and reasons are part of the audit record.
- Someone with `access_request:provision` can record access they requested themselves once others approved it. This is deliberate, for organisations with one administrator; the audit log shows it.

## 8. Database migration

`20261224120000_access_requests`. Apply with `npm run db:deploy`. Existing applications can be requested and need both approvals. No data is changed.

## 9. Rollback

Revert the commit; drop `AccessApproval`, `AccessRequest`, their four enum types, `Employee.membershipId` and the three `Application` columns; delete the `access_requests%` rows from `TenantFeature` and the migration's row from `_prisma_migrations`. Recorded requests are lost.

## 10. Follow-ups

- Periodic access reviews (Phase 6, item 13).
- Recording access people already had, by hand or CSV import.
- Access with an end date; reminders and email for waiting approvals.
