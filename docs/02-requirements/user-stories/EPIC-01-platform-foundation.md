# EPIC-01: Platform foundation

Phase 5 of the [master plan](../../01-product/development-master-plan.md): the multi-tenant, authentication, authorisation and audit capabilities every module depends on. Database tables for this epic exist (CR-0001); the features below are not built yet.

Exit criterion for the epic: tenant isolation and role-based access tests pass.

---

## US-101 Create a customer tenant

**As a** platform super administrator, **I want** to create a tenant with its first organisation and administrator, **so that** a new customer can start using Nexora.

- Priority: MVP · Status: Planned

Acceptance criteria:

1. I enter the tenant name, a unique URL slug, the organisation name and the first administrator's email.
2. The tenant starts in `TRIAL` status and receives all system roles.
3. The administrator receives an invitation and holds the Organisation Administrator role.
4. A duplicate slug is rejected with a clear message.
5. The action is written to the audit log as a platform event.

## US-102 Suspend or reactivate a tenant

**As a** platform super administrator, **I want** to suspend a tenant, **so that** access stops immediately when a customer's contract ends or is breached.

- Priority: MVP · Status: Planned

Acceptance criteria:

1. A suspended tenant's users cannot sign in to it, and their active sessions for it end.
2. Data is kept; reactivation restores access.
3. Both actions are audited with a reason.

## US-103 Manage the organisation profile

**As an** organisation administrator, **I want** to maintain my organisation's name, legal name, country and time zone, **so that** records and reports show the correct details.

- Priority: MVP · Status: Planned

Acceptance criteria:

1. Only users with `organisation:manage` can edit; users with `organisation:read` can view.
2. Changes are validated and audited with before and after values.

## US-104 Manage departments and locations

**As an** organisation administrator, **I want** to create, rename, nest and remove departments and locations, **so that** users, employees and assets can be mapped to the real organisation structure.

- Priority: MVP · Status: Planned

Acceptance criteria:

1. Department names are unique within an organisation; a department can have a parent department.
2. A department cannot be its own ancestor.
3. Removing a department that still has employees or assets is blocked with an explanation.
4. All changes are audited.

## US-105 Invite a user

**As an** organisation administrator, **I want** to invite a person by email and choose their roles, **so that** they can access Nexora with the right permissions.

- Priority: MVP · Status: Planned

Acceptance criteria:

1. The invitation link is single-use and expires after 7 days.
2. Inviting an email that already belongs to another tenant adds a membership to my tenant; it does not reveal the other tenant.
3. I can resend or cancel a pending invitation.
4. The invitation is audited.

## US-106 Accept an invitation and set a password

**As an** invited user, **I want** to accept my invitation and choose a password, **so that** I can sign in.

- Priority: MVP · Status: Planned

Acceptance criteria:

1. The password must be at least 12 characters and is checked against a list of common or breached passwords.
2. The password is stored only as an Argon2id hash.
3. An expired or used link shows a clear message and offers no account details.

## US-107 Sign in and sign out

**As a** user, **I want** to sign in with my email and password and sign out, **so that** only I can use my account.

- Priority: MVP · Status: Planned

Acceptance criteria:

1. Wrong email and wrong password show the same message.
2. After 5 failed attempts the account is locked for 15 minutes; the user and administrators can see it is locked.
3. A successful sign-in creates a server-side session; the cookie is `HttpOnly`, `Secure` (outside local development) and `SameSite=Lax`.
4. Sessions end after 30 minutes of inactivity or 12 hours in total.
5. Signing out revokes the session on the server.
6. Successful and failed sign-ins are audited with IP address and user agent.

## US-108 Choose a tenant after sign-in

**As a** user who belongs to more than one tenant (e.g. an MSP administrator), **I want** to choose which tenant I am working in, **so that** I only see that tenant's data.

- Priority: MVP · Status: Planned

Acceptance criteria:

1. A user with one active membership goes straight to that tenant.
2. A user with several sees only tenants where their membership and the tenant are active.
3. Switching tenant changes the session's active tenant and is audited.

## US-109 Multi-factor authentication

**As a** user, **I want** to protect my account with an authenticator app, **so that** a stolen password alone cannot be used to sign in.

- Priority: MVP · Status: Planned

Acceptance criteria:

1. I can enrol by scanning a QR code and confirming a 6-digit code.
2. I receive one-time recovery codes, shown once and stored hashed.
3. An organisation administrator can require MFA for everyone in the tenant.
4. The MFA secret is encrypted at rest.

## US-110 Manage active sessions

**As a** user, **I want** to see my active sessions and end any of them, **so that** I can sign out a lost device.

- Priority: Later · Status: Planned

Acceptance criteria:

1. The list shows device/browser, IP address, sign-in time and last activity.
2. I can end one session or all other sessions.
3. An administrator can end all sessions of a user in their tenant.

## US-111 Assign roles to users

**As an** organisation administrator, **I want** to assign and remove roles for users in my tenant, **so that** each person has only the access their job needs.

- Priority: MVP · Status: Planned

Acceptance criteria:

1. Only users with `role:manage` can change role assignments.
2. An administrator cannot remove the last Organisation Administrator of a tenant.
3. Changes take effect on the user's next request.
4. Every assignment change is audited with old and new roles.

## US-112 Create custom roles

**As an** organisation administrator, **I want** to create custom roles from the permission catalogue, **so that** I can match my organisation's job functions.

- Priority: Later · Status: Planned

Acceptance criteria:

1. Custom role keys are unique within the tenant.
2. System roles cannot be edited or deleted.
3. A role that is still assigned cannot be deleted.

## US-113 Permissions enforced on the server

**As a** security administrator, **I want** every page, action and API endpoint to check permissions on the server, **so that** users cannot reach data or actions by bypassing the interface.

- Priority: MVP · Status: Planned

Acceptance criteria:

1. A request without a valid session receives 401 (API) or is redirected to sign-in (pages).
2. A request without the required permission receives 403 and is audited as denied.
3. Automated tests cover every route against every system role.

## US-114 Tenant data isolation

**As a** customer, **I want** a guarantee that other customers can never see or change my data, **so that** I can trust Nexora with sensitive information.

- Priority: MVP · Status: Planned

Acceptance criteria:

1. Every tenant-owned query is filtered by the active tenant from the session, never from client input.
2. Requesting another tenant's record by ID returns 404, not 403, so its existence is not revealed.
3. Automated tests attempt cross-tenant read, update and delete for every module and must fail to do so.
4. PostgreSQL Row-Level Security is enabled as a second layer before the first commercial release (ADR-0002).

## US-115 View the audit log

**As an** auditor, **I want** to search the audit log by date, user, action and record, **so that** I can investigate who did what and when.

- Priority: MVP · Status: Planned

Acceptance criteria:

1. Only users with `audit:read` can view it, and only for their own tenant.
2. Results are paginated and can be filtered by date range, user, action and record type.
3. Audit events cannot be edited or deleted through the application.

## US-116 In-app notifications

**As a** user, **I want** to be notified in Nexora when something needs my attention, **so that** I don't miss approvals or changes.

- Priority: Later · Status: Planned

Acceptance criteria:

1. Notifications show in the app with unread count.
2. Notification records are tenant-scoped and visible only to their recipient.
