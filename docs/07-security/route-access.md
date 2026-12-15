# Route access matrix

What happens when each kind of caller opens each page, runs each server action or calls each API route (US-113).

Source of truth: [`src/modules/platform/rbac/access.ts`](../../src/modules/platform/rbac/access.ts). Pages and actions call `requirePageAccess("<route>")` or `requireActionAccess("<action>")`, which read that registry. Tests fail if a page, action or API route is missing from the registry, if it does not call its guard first, or if this table does not match the registry and the [RBAC matrix](rbac-matrix.md). The integration test `tests/integration/access-matrix.test.ts` runs the real guards with a real session for every column below.

To change access: edit the registry, then regenerate this table (or edit it by hand); the tests show any mismatch.

| Symbol     | Meaning                                                                                 |
| ---------- | --------------------------------------------------------------------------------------- |
| ✓          | Allowed                                                                                 |
| 404        | Signed in but not allowed: answered "not found" and audited as `auth.permission_denied` |
| sign-in    | Not signed in: sent to the sign-in page                                                 |
| choose org | Signed in without an active organisation: sent home to choose one                       |

"No organisation" is a signed-in user who has not chosen an organisation (or belongs to none). "Platform admin" is the super administrator outside any organisation; if they are also a member of an organisation, that membership's roles apply there.

Why "not found" and not "forbidden": answering 404 does not reveal that a page or record exists (US-114). API routes added later will answer 401 when not signed in and 404 when not allowed, for the same reason.

| Page / action                        | Needs                         | Anonymous | No organisation | Platform admin | Organisation Administrator | IT Administrator | IAM Administrator | Security Analyst | Manager | Auditor | Employee |
| ------------------------------------ | ----------------------------- | --------- | --------------- | -------------- | -------------------------- | ---------------- | ----------------- | ---------------- | ------- | ------- | -------- |
| `/`                                  | Anyone                        | ✓         | ✓               | ✓              | ✓                          | ✓                | ✓                 | ✓                | ✓       | ✓       | ✓        |
| `/sign-in`                           | Anyone                        | ✓         | ✓               | ✓              | ✓                          | ✓                | ✓                 | ✓                | ✓       | ✓       | ✓        |
| `/set-password`                      | Anyone                        | ✓         | ✓               | ✓              | ✓                          | ✓                | ✓                 | ✓                | ✓       | ✓       | ✓        |
| `/forgot-password`                   | Anyone                        | ✓         | ✓               | ✓              | ✓                          | ✓                | ✓                 | ✓                | ✓       | ✓       | ✓        |
| `/reset-password`                    | Anyone                        | ✓         | ✓               | ✓              | ✓                          | ✓                | ✓                 | ✓                | ✓       | ✓       | ✓        |
| `/app`                               | Any signed-in user            | sign-in   | ✓               | ✓              | ✓                          | ✓                | ✓                 | ✓                | ✓       | ✓       | ✓        |
| `/app/account/sessions`              | Any signed-in user            | sign-in   | ✓               | ✓              | ✓                          | ✓                | ✓                 | ✓                | ✓       | ✓       | ✓        |
| `/app/people`                        | `user:read`                   | sign-in   | choose org      | choose org     | ✓                          | ✓                | ✓                 | 404              | 404     | ✓       | 404      |
| `/app/people/invite`                 | `user:manage` + `role:manage` | sign-in   | choose org      | choose org     | ✓                          | 404              | 404               | 404              | 404     | 404     | 404      |
| `/app/people/[userId]`               | `user:read`                   | sign-in   | choose org      | choose org     | ✓                          | ✓                | ✓                 | 404              | 404     | ✓       | 404      |
| `/app/organisation`                  | `organisation:read`           | sign-in   | choose org      | choose org     | ✓                          | ✓                | ✓                 | ✓                | ✓       | ✓       | 404      |
| `/app/organisation/departments`      | `organisation:read`           | sign-in   | choose org      | choose org     | ✓                          | ✓                | ✓                 | ✓                | ✓       | ✓       | 404      |
| `/app/organisation/departments/new`  | `organisation:manage`         | sign-in   | choose org      | choose org     | ✓                          | 404              | 404               | 404              | 404     | 404     | 404      |
| `/app/organisation/departments/[id]` | `organisation:read`           | sign-in   | choose org      | choose org     | ✓                          | ✓                | ✓                 | ✓                | ✓       | ✓       | 404      |
| `/app/organisation/locations`        | `organisation:read`           | sign-in   | choose org      | choose org     | ✓                          | ✓                | ✓                 | ✓                | ✓       | ✓       | 404      |
| `/app/organisation/locations/new`    | `organisation:manage`         | sign-in   | choose org      | choose org     | ✓                          | 404              | 404               | 404              | 404     | 404     | 404      |
| `/app/organisation/locations/[id]`   | `organisation:read`           | sign-in   | choose org      | choose org     | ✓                          | ✓                | ✓                 | ✓                | ✓       | ✓       | 404      |
| `/app/audit`                         | `audit:read`                  | sign-in   | choose org      | choose org     | ✓                          | 404              | 404               | ✓                | 404     | ✓       | 404      |
| `/app/notifications`                 |                               | sign-in   | choose org      | choose org     | ✓                          | ✓                | ✓                 | ✓                | ✓       | ✓       | ✓        |
| `/app/platform/tenants`              | Platform administrator        | sign-in   | 404             | ✓              | 404                        | 404              | 404               | 404              | 404     | 404     | 404      |
| `/app/platform/tenants/new`          | Platform administrator        | sign-in   | 404             | ✓              | 404                        | 404              | 404               | 404              | 404     | 404     | 404      |
| `/app/platform/tenants/[id]`         | Platform administrator        | sign-in   | 404             | ✓              | 404                        | 404              | 404               | 404              | 404     | 404     | 404      |
| `auth.signIn`                        | Anyone                        | ✓         | ✓               | ✓              | ✓                          | ✓                | ✓                 | ✓                | ✓       | ✓       | ✓        |
| `auth.setPassword`                   | Anyone                        | ✓         | ✓               | ✓              | ✓                          | ✓                | ✓                 | ✓                | ✓       | ✓       | ✓        |
| `auth.forgotPassword`                | Anyone                        | ✓         | ✓               | ✓              | ✓                          | ✓                | ✓                 | ✓                | ✓       | ✓       | ✓        |
| `auth.resetPassword`                 | Anyone                        | ✓         | ✓               | ✓              | ✓                          | ✓                | ✓                 | ✓                | ✓       | ✓       | ✓        |
| `session.signOut`                    | Anyone                        | ✓         | ✓               | ✓              | ✓                          | ✓                | ✓                 | ✓                | ✓       | ✓       | ✓        |
| `session.switchTenant`               | Any signed-in user            | sign-in   | ✓               | ✓              | ✓                          | ✓                | ✓                 | ✓                | ✓       | ✓       | ✓        |
| `account.endSession`                 | Any signed-in user            | sign-in   | ✓               | ✓              | ✓                          | ✓                | ✓                 | ✓                | ✓       | ✓       | ✓        |
| `account.endOtherSessions`           | Any signed-in user            | sign-in   | ✓               | ✓              | ✓                          | ✓                | ✓                 | ✓                | ✓       | ✓       | ✓        |
| `people.invite`                      | `user:manage` + `role:manage` | sign-in   | choose org      | choose org     | ✓                          | 404              | 404               | 404              | 404     | 404     | 404      |
| `people.setRoles`                    | `role:manage`                 | sign-in   | choose org      | choose org     | ✓                          | 404              | 404               | 404              | 404     | 404     | 404      |
| `people.resendInvitation`            | `user:manage`                 | sign-in   | choose org      | choose org     | ✓                          | 404              | 404               | 404              | 404     | 404     | 404      |
| `people.cancelInvitation`            | `user:manage`                 | sign-in   | choose org      | choose org     | ✓                          | 404              | 404               | 404              | 404     | 404     | 404      |
| `notifications.open`                 |                               | sign-in   | choose org      | choose org     | ✓                          | ✓                | ✓                 | ✓                | ✓       | ✓       | ✓        |
| `notifications.markAllRead`          |                               | sign-in   | choose org      | choose org     | ✓                          | ✓                | ✓                 | ✓                | ✓       | ✓       | ✓        |
| `people.endSessions`                 | `user:manage`                 | sign-in   | choose org      | choose org     | ✓                          | 404              | 404               | 404              | 404     | 404     | 404      |
| `people.changeMember`                | `user:manage`                 | sign-in   | choose org      | choose org     | ✓                          | 404              | 404               | 404              | 404     | 404     | 404      |
| `organisation.updateProfile`         | `organisation:manage`         | sign-in   | choose org      | choose org     | ✓                          | 404              | 404               | 404              | 404     | 404     | 404      |
| `organisation.saveDepartment`        | `organisation:manage`         | sign-in   | choose org      | choose org     | ✓                          | 404              | 404               | 404              | 404     | 404     | 404      |
| `organisation.deleteDepartment`      | `organisation:manage`         | sign-in   | choose org      | choose org     | ✓                          | 404              | 404               | 404              | 404     | 404     | 404      |
| `organisation.saveLocation`          | `organisation:manage`         | sign-in   | choose org      | choose org     | ✓                          | 404              | 404               | 404              | 404     | 404     | 404      |
| `organisation.deleteLocation`        | `organisation:manage`         | sign-in   | choose org      | choose org     | ✓                          | 404              | 404               | 404              | 404     | 404     | 404      |
| `tenants.create`                     | Platform administrator        | sign-in   | 404             | ✓              | 404                        | 404              | 404               | 404              | 404     | 404     | 404      |
| `tenants.changeStatus`               | Platform administrator        | sign-in   | 404             | ✓              | 404                        | 404              | 404               | 404              | 404     | 404     | 404      |
| `tenants.resendSetupLink`            | Platform administrator        | sign-in   | 404             | ✓              | 404                        | 404              | 404               | 404              | 404     | 404     | 404      |
| `/api/health`                        | Anyone                        | ✓         | ✓               | ✓              | ✓                          | ✓                | ✓                 | ✓                | ✓       | ✓       | ✓        |
