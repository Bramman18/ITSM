# CR-0019: Periodic access reviews

| Field        | Value                                      |
| ------------ | ------------------------------------------ |
| Date         | 2026-12-24                                 |
| Type         | Feature                                    |
| Phase        | Phase 6 – Employee and identity management |
| User stories | US-214, US-215, US-216 (new)               |
| Status       | Done                                       |

## 1. Summary

Access administrators start a review; managers or application owners confirm for each employee whether the access is still needed. What is not needed, or not confirmed by anyone when the review is closed, goes to the existing "To remove" list.

## 2. Reason

Master plan Phase 6, item 13 "Periodic access reviews". Access tends to stay after people change jobs, and auditors ask for regular confirmation.

## 3. Scope

- **In scope:** starting a review for all applications or one; confirming many at once; stepping in; closing and cancelling; showing when the next review is due; a switch per customer.
- **Out of scope:** starting reviews and sending reminders automatically (needs a background job, which Nexora does not have yet); email; reviewing access that is not recorded in Nexora; read-only view and export for auditors.

## 4. Changes made

| Area     | Change                                                                                                                                                                                                                                                           |
| -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Database | Migration `access_reviews`: tables `AccessReview` and `AccessReviewItem` with forced Row-Level Security; `AccessRequest.removalRequestedAt` and `removalReason`. CHECKs: only given access can wait for removal; an ended review and a decided item have a time. |
| Backend  | New module `access-reviews`: `rules.ts`, `people.ts` (who confirms), `service.ts`, `queries.ts`. "To remove" also lists access marked by a review. Recording access as removed ends its open review item.                                                        |
| Features | New option "Access reviews" under "Access requests".                                                                                                                                                                                                             |
| UI       | "Access reviews" tab under Requests: list, start, and a page per review. The request page shows review decisions and why access is to be removed.                                                                                                                |
| Access   | 3 new pages and 4 new actions in the registry.                                                                                                                                                                                                                   |
| Tests    | `access-reviews.test.ts` (13 integration tests), `rules.test.ts` (4); the access matrix covers the new pages and actions.                                                                                                                                        |

No new dependencies or services.

## 5. Decisions

- **A review only marks access as to be removed.** Removing it stays a separate, recorded step (US-213), as with approvals and giving access.
- **"Remove" takes effect at once,** not when the review closes, so unneeded access does not wait for the slowest reviewer. It can be changed back until the access is removed or the review ends.
- **Undecided means remove, but never silently:** closing needs a tick that shows how many it concerns. Cancelling is there for reviews started by mistake.
- **Who confirms is worked out at that moment,** with the same rules as approvals. "Manager" and "owner" need only reporting lines and application owners, not the approval options.
- **One open review per access,** so two reviews cannot contradict each other.
- **After a review has ended, a removal mark cannot be undone.** The access is removed and the employee can request it again.
- **Repeating is a reminder on the page,** started by a person.
- **Switched on for existing tenants** with access requests, as in CR-0018.

## 6. Acceptance criteria and verification

| Story  | How verified                                                                                                                                 | Result |
| ------ | -------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| US-214 | Unit and integration tests; browser: review started for managers, repeating every 3 months                                                   | Pass   |
| US-215 | Integration tests; browser: a manager kept one access and marked one for removal                                                             | Pass   |
| US-216 | Integration tests; browser: closed with undecided access, which appeared under "To remove". Cancelling and "overdue" by automated tests only | Pass   |

**Checks:** format, lint, typecheck, 358 unit and integration tests, production build. The "Request" link was limited to administrators after the browser test (reviewers cannot open the request); that last change was not opened in the browser again. The test data was deleted afterwards.

## 7. Security review

- Nobody can confirm their own access, administrators included.
- Reviewers see only the access they confirm or decided on; anything else is "not found".
- The form sends the decision the person saw, so it cannot overwrite a newer one. Several decisions are saved together or not at all.
- Item ids are looked up within the review and the tenant; Row-Level Security applies as well.
- Starting, closing, cancelling and every decision are audited.

## 8. Database migration

`20261224150000_access_reviews`. Apply with `npm run db:deploy`. Adds the option to tenants that have access requests; no other data is changed.

## 9. Rollback

Revert the commit; drop `AccessReviewItem`, `AccessReview`, their two enum types and the two `AccessRequest` columns; delete the `access_requests.reviews` rows from `TenantFeature` and the migration's row from `_prisma_migrations`. Recorded reviews are lost.

## 10. Follow-ups

- Start repeating reviews and send reminders automatically, once background jobs exist.
- Read-only view and export of reviews for auditors.
- Recording access people already had, so it can be reviewed too.
