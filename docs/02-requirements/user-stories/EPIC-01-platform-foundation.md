# EPIC-01: Platform foundation

Phase 5 of the [master plan](../../01-product/development-master-plan.md): the multi-tenant, authentication, authorisation and audit capabilities every module depends on. Database tables for this epic exist (CR-0001). Sign-in and super-admin set-up are built in CR-0003, tenant management in CR-0004, layout, invitations and role assignment in CR-0005, password reset in CR-0006; the other stories are not built yet.

Exit criterion for the epic: tenant isolation and role-based access tests pass.

---

## US-101 Create a customer tenant

**As a** platform super administrator, **I want** to create a tenant with its first organisation and administrator, **so that** a new customer can start using Nexora.

- Priority: MVP · Status: **Done** (CR-0004)

Acceptance criteria:

1. I enter the tenant name, a unique short code (slug: 3–40 lowercase letters, numbers and hyphens), the organisation name and the first administrator's name and email. The slug is suggested from the name.
2. The tenant starts in `TRIAL` status and receives all system roles.
3. The administrator holds the Organisation Administrator role. A new person receives a set-up link by email; a person who already has a Nexora account receives an "you now have access" email and keeps their password.
4. I can re-send the set-up link to an administrator who has not set a password yet.
5. A duplicate or reserved slug is rejected with a clear message.
6. Only platform super administrators can see or use tenant management; anyone else gets "not found".
7. The action is written to the audit log as a platform event.
8. I can see a list of all tenants with status, member count and creation date, and open each one.

## US-102 Suspend or reactivate a tenant

**As a** platform super administrator, **I want** to suspend a tenant, **so that** access stops immediately when a customer's contract ends or is breached.

- Priority: MVP · Status: **Done** (CR-0004)

Acceptance criteria:

1. A reason is required to suspend or reactivate.
2. A suspended tenant's users cannot work in it, and their active sessions for it end at once.
3. Data is kept; reactivation restores access.
4. Both actions are audited with the reason and shown in the tenant's history.

## US-103 Manage the organisation profile

**As an** organisation administrator, **I want** to maintain my organisation's name, legal name, country and time zone, **so that** records and reports show the correct details.

- Priority: MVP · Status: **Done** (CR-0007)

Acceptance criteria:

1. Only users with `organisation:manage` can edit; users with `organisation:read` can view. Anyone else gets "not found" and the attempt is audited.
2. Changes are validated and audited with before and after values. The name is required (2–120 characters); legal name and industry are optional.
3. Country is chosen from the ISO 3166-1 list and the time zone from the IANA list (current names, e.g. Asia/Kolkata). Values outside those lists are rejected.
4. Saving without changes records nothing. The page shows the change history (who, when, field: before → after).

## US-104 Manage departments and locations

**As an** organisation administrator, **I want** to create, rename, nest and remove departments and locations, **so that** users, employees and assets can be mapped to the real organisation structure.

- Priority: MVP · Status: **Done** (CR-0007) — criterion 3's employee and asset checks are added when those records exist (EPIC employees, EPIC assets).

Acceptance criteria:

1. Department names are unique within an organisation, ignoring upper and lower case; a department can have a parent department. Departments have an optional code and cost centre and are listed as a tree.
2. A department cannot be its own ancestor: the "Part of" list leaves out the department and its sub-departments, and the server refuses a loop.
3. Removing a department that still has sub-departments is blocked with an explanation. The same applies to employees (done in CR-0015, US-205) and assets once they exist.
4. Locations have a name (unique, ignoring case), an optional address and a country from the ISO list.
5. All changes (create, change, remove) are audited with before and after values and shown as history on the record. Viewing needs `organisation:read`; changing needs `organisation:manage`.

## US-105 Invite a user

**As an** organisation administrator, **I want** to invite a person by email and choose their roles, **so that** they can access Nexora with the right permissions.

- Priority: MVP · Status: **Done** (CR-0005)

Acceptance criteria:

1. I enter the person's name and email and choose one or more roles (Employee is pre-selected). Inviting needs both `user:manage` and `role:manage`.
2. A new person receives a set-up link by email; the link is single-use and expires after 7 days.
3. Inviting an email that already has a Nexora account adds a membership to my tenant and sends an access notice; their password is untouched and neither the email nor the screen reveals their other tenants. I see the same confirmation in both cases.
4. Inviting someone who is already a member of my tenant is rejected with a clear message.
5. I can see who is still pending (has not set a password), re-send their link, or cancel the invitation, which removes them from my tenant and voids the link.
6. Every invitation, re-send and cancellation is audited.

## US-106 Accept an invitation and set a password

**As an** invited user, **I want** to open my set-up link and choose a password, **so that** I can sign in.

- Priority: MVP · Status: **Done** (CR-0003)

Acceptance criteria:

1. The set-up link is emailed to me, is single-use and expires after 7 days.
2. The password must be 12–128 characters, must not contain my email name, and is checked against a list of common passwords. (Checking against known breached passwords is a follow-up.)
3. The password is stored only as an Argon2id hash.
4. An expired, used or unknown link shows the same clear message and reveals no account details.
5. Setting the password activates my account and is audited.

## US-107 Sign in and sign out

**As a** user, **I want** to sign in with my email and password and sign out, **so that** only I can use my account.

- Priority: MVP · Status: **Done** (CR-0003)

Acceptance criteria:

1. Wrong email and wrong password show the same message.
2. After 5 failed attempts the account is locked for 15 minutes; the user and administrators can see it is locked.
3. A successful sign-in creates a server-side session; the cookie is `HttpOnly`, `Secure` (outside local development) and `SameSite=Lax`.
4. Sessions end after 30 minutes of inactivity or 12 hours in total.
5. Signing out revokes the session on the server.
6. Successful and failed sign-ins are audited with IP address and user agent.

## US-108 Choose a tenant after sign-in

**As a** user who belongs to more than one tenant (e.g. an MSP administrator), **I want** to choose which tenant I am working in, **so that** I only see that tenant's data.

- Priority: MVP · Status: **Done** (CR-0003)

Acceptance criteria:

1. A user with one active membership goes straight to that tenant.
2. A user with several sees only tenants where their membership and the tenant are active.
3. Switching tenant changes the session's active tenant and is audited.

## US-109 Multi-factor authentication

**As a** user, **I want** to protect my account with an authenticator app, **so that** a stolen password alone cannot be used to sign in.

- Priority: Later · Status: Planned — product owner decision 2026-12-15: two-step login is not required for now. The `mfaEnabled` / `mfaSecret` fields stay in the schema so it can be added without redesign.

Acceptance criteria:

1. I can enrol by scanning a QR code and confirming a 6-digit code.
2. I receive one-time recovery codes, shown once and stored hashed.
3. An organisation administrator can require MFA for everyone in the tenant.
4. The MFA secret is encrypted at rest.

## US-110 Manage active sessions

**As a** user, **I want** to see my active sessions and end any of them, **so that** I can sign out a lost device.

- Priority: MVP (brought forward by the product owner, 2026-12-15) · Status: **Done** (CR-0012)

Acceptance criteria:

1. "My account" (at the bottom of the menu) lists my open sessions: browser and operating system, IP address, sign-in time, last activity and the organisation each is working in. The one I am using is marked "This device". It works with or without an active organisation.
2. I can end any one of my other sessions, or all of them at once; my current session stays signed in (to end it, I sign out). Ending takes effect on that device's next request. I cannot end anyone else's session this way.
3. An administrator with `user:manage` can end all of a member's sessions that are working in their organisation, from the member page, which shows how many there are. Sessions the person has in other organisations are not shown or touched. Administrators cannot do this to themselves (they use "My account").
4. Every ending is audited (`auth.session_ended`, `auth.other_sessions_ended`, `user.sessions_ended`) with the number of sessions ended.

## US-111 Assign roles to users

**As an** organisation administrator, **I want** to assign and remove roles for users in my tenant, **so that** each person has only the access their job needs.

- Priority: MVP · Status: **Done** (CR-0005)

Acceptance criteria:

1. Only users with `role:manage` can change role assignments; others see roles read-only.
2. Every member keeps at least one role.
3. An administrator cannot remove the last Organisation Administrator of a tenant (including themself).
4. Changes take effect on the user's next request.
5. Every assignment change is audited with old and new roles.

## US-112 Create custom roles

**As an** organisation administrator, **I want** to create custom roles from the permission catalogue, **so that** I can match my organisation's job functions.

- Priority: Later · Status: Planned

Acceptance criteria:

1. Custom role keys are unique within the tenant.
2. System roles cannot be edited or deleted.
3. A role that is still assigned cannot be deleted.

## US-113 Permissions enforced on the server

**As a** security administrator, **I want** every page, action and API endpoint to check permissions on the server, **so that** users cannot reach data or actions by bypassing the interface.

- Priority: MVP · Status: **Done** (CR-0005, CR-0009)

Acceptance criteria:

1. A request without a valid session is redirected to sign-in (pages and server actions). API routes that need a session will answer 401; today the only API route, `/api/health`, is public.
2. A request without the required permission is answered "not found" (404), so the page or record is not revealed, and is audited as `auth.permission_denied` with the missing permissions and the page or action. (Changed from 403 in CR-0005 for the same reason as US-114 criterion 2.)
3. Every page, server action and API route is listed in one access registry, and calls its guard before doing anything else. A test fails when one is missing or skips its guard.
4. Automated tests cover every page and server action against every system role, a platform administrator, a user without an organisation and an anonymous visitor, using real sign-ins. The expected results are published in `docs/07-security/route-access.md`.

## US-114 Tenant data isolation

**As a** customer, **I want** a guarantee that other customers can never see or change my data, **so that** I can trust Nexora with sensitive information.

- Priority: MVP · Status: **Done** (CR-0009, CR-0010)

Acceptance criteria:

1. Every tenant-owned query is filtered by the active tenant from the session, never from client input. A test checks that no tenant page or server action reads a tenant id from the form or the address.
2. Requesting another tenant's record by ID returns 404, not 403, so its existence is not revealed.
3. Automated tests attempt cross-tenant read, update and delete for every module and must fail to do so.
4. PostgreSQL Row-Level Security is enabled as a second layer before the first commercial release (ADR-0002): the application connects with a login that is not a superuser, every table that carries a tenant is protected, and a query without a tenant context sees no tenant rows. Uses of the cross-tenant system view are limited to a documented list, checked by a test.
5. Audit events cannot be changed or deleted, even directly in the database by the application's account (only a marked maintenance transaction may delete them).

## US-115 View the audit log

**As an** auditor, **I want** to search the audit log by date, user, action and record, **so that** I can investigate who did what and when.

- Priority: MVP · Status: **Done** (CR-0008)

Acceptance criteria:

1. Only users with `audit:read` can view it, and only for their own tenant. Anyone else gets "not found" and the attempt is audited.
2. Results are paginated (50 per page, newest first) and can be filtered by date range (whole UTC days, both ends included), person (including "System"), action (one action or a whole area such as "Sign-in and access") and record type. Filters are kept in the address, so a search can be bookmarked or shared.
3. Audit events cannot be edited or deleted through the application.
4. Each entry shows when, who (name, email, IP address), what (readable name and the technical action), the record (with links to all its entries and, where one exists, its page) and the details, with changes shown as "field: before → after".

## US-116 In-app notifications

**As a** user, **I want** to be notified in Nexora when something needs my attention, **so that** I don't miss approvals or changes.

- Priority: MVP (brought forward by the product owner, 2026-12-15) · Status: **Done** (CR-0014)

Acceptance criteria:

1. A bell in the header shows how many unread notifications I have in the organisation I am working in. The Notifications page lists them newest first (the latest 100), unread ones highlighted, with when they happened.
2. Notification records are tenant-scoped and visible only to their recipient: other people, and other organisations, cannot see, open or mark them. Tenant scoping is also enforced by Row-Level Security.
3. Opening a notification marks it read and takes me to the related page, if it has one. I can mark everything read at once.
4. I am notified when: I am added to an organisation, my roles there change, my suspended access is restored, or an administrator signs me out of the organisation. Each says who did it. Nobody is notified about their own action.
5. A notification is created in the same transaction as the change it describes, so a change that fails never leaves a notification behind. Notifications do not repeat what the audit log already records (they are not audited themselves).
6. Other modules can send notifications through one function (`notify`), so approvals and alerts in later phases reuse it.

## US-117 Set up the platform super administrator

**As the** Nexora owner, **I want** a secure way to create the first platform super administrator account, **so that** I can sign in and administer the platform without anyone else handling my password.

- Priority: MVP · Status: **Done** (CR-0003)

Acceptance criteria:

1. A command (`npm run platform:bootstrap -- --email <email> --name "<name>"`) creates or updates the account and marks it as platform super administrator.
2. The command never takes a password; it issues a single-use set-up link (US-106), emails it, and also prints it for local use.
3. Running it again for the same email issues a fresh link and cancels any earlier unused link.
4. The action is audited as a platform event.

## US-118 Send system emails

**As the** platform, **I want** to send transactional emails such as set-up links, **so that** users receive them without manual steps.

- Priority: MVP · Status: **Done** (CR-0003)

Acceptance criteria:

1. Email is sent through Gmail SMTP using an app password held only in `.env` (production: AWS Secrets Manager).
2. When SMTP is not configured (local development or tests), the email is written to the server log instead, and nothing fails.
3. A failed send is logged without exposing credentials.

## US-119 Find my way around the application

**As a** signed-in user, **I want** a consistent header with navigation, my organisation and a sign-out button on every page, **so that** I can move between areas without typing addresses.

- Priority: MVP · Status: **Done** (CR-0005; the header became a side menu in CR-0025, see US-124)

Acceptance criteria:

1. Every page under `/app` shows the Nexora name, the current organisation, my name and a sign-out button.
2. Navigation shows only the areas I am allowed to use (Users and roles needs `user:read`; Tenants needs platform super administrator).
3. The current area is highlighted.
4. Pages I am not allowed to use return "not found", and the denial is audited.

## US-120 Reset a forgotten password

**As a** user who has forgotten my password, **I want** to get a reset link by email, **so that** I can get back in without asking an administrator.

- Priority: MVP · Status: **Done** (CR-0006)

Acceptance criteria:

1. The sign-in page has a "Forgot password?" link where I enter my email.
2. The page always shows the same message ("if an account exists, we have emailed a link") and takes about the same time, so it never reveals whether an email has an account.
3. An active account receives a reset link that works once and expires after 1 hour; requesting a new link cancels older ones. A person who was invited but never set a password receives a fresh set-up link instead. Disabled accounts receive nothing.
4. At most 3 links are emailed per account per hour; extra requests are silently ignored.
5. The new password follows the same rules as US-106. Setting it ends all my sessions, clears any lockout, and sends me a "your password was changed" email.
6. Requests and resets are audited.

## US-121 Suspend, reactivate or remove a member

**As an** organisation administrator, **I want** to suspend, reactivate or remove a person in my organisation, **so that** access stops at once when someone leaves, changes job or is under investigation, without losing the record of what they did.

- Priority: MVP · Status: **Done** (CR-0011)

Acceptance criteria:

1. With `user:manage`, I can suspend an active member, reactivate a suspended member, or remove an active or suspended member. A reason of 5 to 500 characters is required for each, and the action is audited with it (`user.suspended`, `user.reactivated`, `user.removed`). Pending invitations keep using "Cancel invitation" (US-105).
2. Suspension takes effect on the person's next request: they can no longer open this organisation, and it is no longer offered when they choose an organisation. Their access to other organisations is unaffected. Their roles are kept and apply again after reactivation.
3. Removal deletes the membership and its roles; the person's Nexora account and the audit history stay. If they belong to no other organisation (and are not a platform administrator), all their sessions end and unused set-up links stop working.
4. I cannot suspend or remove myself, and nobody can suspend or remove the last active Organisation Administrator.
5. The member page shows the controls only to people with `user:manage`, shows the current status, and lists suspensions, reactivations and their reasons in its history. The People list shows suspended members as "Suspended".
6. Another organisation's members cannot be suspended or removed (they are "not found"), and the actions are covered by the route access matrix.

## US-122 Choose which features a customer has

**As a** platform super administrator, **I want** to switch features on or off for each tenant, **so that** each customer gets what they agreed to buy.

- Priority: MVP · Status: **Done** (CR-0017)

Acceptance criteria:

1. A tenant's page lists every feature Nexora offers with a switch. Core functions (people, roles, organisation, notifications, audit log) are always on and are not listed as switches.
2. When a feature is off, nobody in that tenant can use it, whatever their role: its menu item disappears and its pages and actions answer "not found". This applies from each person's next request.
3. Switching a feature off deletes nothing. Switching it on again brings the data back.
4. Only platform super administrators can change the switches. A tenant cannot change its own, not even through the database (Row-Level Security).
5. Every change is audited (`platform.tenant_features_changed`) with what was switched on and off, and appears in the tenant's history.
6. Existing and new tenants start with every feature available at that time. A feature added to Nexora later is off for existing tenants until it is switched on.
7. Plans, prices, invoices and payment are out of scope until commercial launch (Phase 16).

## US-123 Choose the options inside a feature

**As a** platform super administrator, **I want** to switch individual options within a feature, **so that** customers can buy a smaller or larger version of it.

- Priority: MVP · Status: **Done** (CR-0017)

Acceptance criteria:

1. Features can have options, each with its own switch. The first ones are "Managers and reporting lines" (Employee records) and "Application owners" (Application catalogue).
2. An option works only while its feature is on. An option that needs another feature (application owners need employee records) cannot be switched on without it, and the message says what is missing.
3. When an option is off, its fields, columns and filters are hidden, its values are not sent to the browser on those pages, and forms cannot change them. Stored values are kept.
4. Rules that belong to an option do not apply while it is off, so nobody is blocked by something they cannot see.

## US-124 Find everything in one grouped menu

**As a** signed-in user, **I want** one menu where pages that belong together are grouped, **so that** I know where my account, the tenants and every feature are.

- Priority: MVP · Status: **Done** (CR-0025)

Acceptance criteria:

1. The menu at the left side of every page under `/app` has the groups My work, People, Applications, Equipment, Settings and, for the platform super administrator, Nexora owner. My account and Sign out are always at the bottom.
2. A page is shown only when I may open it and my organisation has the feature or option. A group without pages is not shown.
3. The page I am on is marked, also when I open a record below it. Only one item is marked.
4. On small screens the menu opens with a button. It can be used with the keyboard, and a link skips the menu.
5. A page has the same name in the menu, on the home page and in its title.

## US-125 See what needs my attention

**As a** signed-in user, **I want** the home page to show what waits for me, **so that** I do not have to look through every page.

- Priority: MVP · Status: **Done** (CR-0025)

Acceptance criteria:

1. The home page counts: requests to approve, access to review, access to give and to remove, tasks for people who join or leave, equipment with people who left, and licences that end soon or are used more than bought.
2. Each line opens the page that shows it. Urgent lines (such as overdue tasks and access to remove) come first.
3. I see only what my role and my organisation's features allow. When nothing waits, the list is not shown.
4. Below the list, a tile for each menu group leads to its pages.

## US-126 Read Nexora comfortably

**As a** user, **I want** one consistent look with readable colours, **so that** I can work in Nexora all day.

- Priority: MVP · Status: **Done** (CR-0025)

Acceptance criteria:

1. Colours and the font are defined in one place and used on every page, including sign-in.
2. Text has a contrast of at least 4.5 to 1 (WCAG AA) in light and dark mode; a test checks the main colour pairs.
3. Light or dark follows the setting of the person's device.
