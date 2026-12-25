# Changelog

All notable changes to Nexora are recorded here. Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/); versions follow [Semantic Versioning](https://semver.org/). Each entry names its change record in [`docs/changes/`](docs/changes/).

## [Unreleased]

### CR-0025 — New design with a grouped menu (2026-12-26)

- Added: a side menu that groups all pages by subject, with My account and Sign out at the bottom; on small screens it opens with a button (US-124).
- Added: "Needs your attention" and a tile for each menu group on the home page (US-125).
- Changed: new colours and font on every page, in light and dark mode (US-126).
- Changed: "Assets" is now "Equipment", "People" is "Users and roles" and "My sessions" is "My account".

### CR-0024 — Software licences (2026-12-26)

- Added: software licences with seats, dates and cost, and who uses them (US-307, US-308).
- Added: people with access but no licence, and giving it to all of them (US-309).
- Added: options "Software licences" and "Licences per employee" (migration `licences`).

### CR-0023 — Import of existing equipment (2026-12-26)

- Added: import equipment from a CSV file, with who has it (US-306).
- Added: option "Equipment import", switched on for tenants with IT assets (migration `asset_import`).

### CR-0022 — Register of IT equipment (2026-12-26)

- Added: a register of laptops, phones, servers and other equipment, with search, status, purchase and warranty (US-301, US-303, US-304).
- Added: hand equipment to employees and take it back, with who had it before (US-302).
- Added: employees see their own equipment on the home page and are notified; leaving checklists list what must be collected (US-305).
- Added: feature "IT assets" with three options; tables `Asset` and `AssetAssignment` (migration `assets`).
- Fixed: dates that do not exist, such as 30 February, are refused for employees.
- Fixed: labels point to the right field when a page has two forms with the same field.

### CR-0021 — Checklists for joining, changing job and leaving (2026-12-25)

- Added: checklists with tasks for managers, people administrators, IT and the access team; started for new employees on request and for leavers automatically (US-219).
- Added: "My tasks", with a link on the home page and notifications (US-220).
- Added: each organisation can change the ready-made tasks (US-221).
- Added: options "Joining and leaving checklists" and "Own checklist tasks"; tables `Checklist`, `ChecklistTask` and `ChecklistTemplate` (migration `checklists`).

### CR-0020 — CSV import of employees and existing access (2026-12-25)

- Added: import employees from a CSV file, with managers, and optionally new departments and locations (US-217).
- Added: import the access people had before Nexora; it is shown as existing access and can be reviewed (US-218).
- Added: options "Employee import" and "Existing access import", switched on for tenants with the features they belong to.
- Added: column `AccessRequest.preexisting` (migration `csv_import`).

### CR-0019 — Periodic access reviews (2026-12-24)

- Added: access reviews, in which managers or application owners confirm who still needs access; the rest goes to "To remove" (US-214 to US-216).
- Added: option "Access reviews", switched on for tenants with access requests.
- Added: tables `AccessReview` and `AccessReviewItem` (migration `access_reviews`).

### CR-0018 — Access requests and approvals (2026-12-24)

- Added: employees request applications; the manager and the application owner approve; IT records access given and removed (US-210 to US-213). Access administrators decide when nobody else can.
- Added: employees can be linked to their sign-in account, one by one or by matching email (US-209).
- Added: feature "Access requests" with options for manager and owner approval, switched on for existing tenants.
- Added: tables `AccessRequest` and `AccessApproval` (migration `access_requests`).
- Changed: marking an employee as left cancels their open requests and lists access still to remove.

### CR-0017 — Features and options per customer (2026-12-24)

- Added: the platform administrator chooses which features each tenant has, and which options inside them (US-122, US-123). Switched-off parts are hidden and blocked for every role; their data is kept.
- Added: table `TenantFeature` with Row-Level Security that refuses tenant writes (migration `tenant_features`). Existing and new tenants have everything until something is switched off.

### CR-0016 — Application catalogue and owners (2026-12-24)

- Added: Applications area with search, filters, add and edit, and change history (US-206, US-207).
- Added: owner and backup owner for each application; an owner of active applications cannot be marked as left (US-208).
- Added: table `Application` with database rules and Row-Level Security (migration `applications`); five demo applications in the local seed.
- Fixed: the record of someone who has left can be corrected when their manager has also left, and keeps the manager's name.

### CR-0015 — Employee records (2026-12-16)

- Added: Employees area: list with search and filters, add and edit, direct reports and change history (US-201, US-202).
- Added: status (Active, On leave, Left) with exit dates; a manager cannot leave while people report to them (US-203).
- Added: reporting lines with loop protection (US-204).
- Changed: departments and locations in use by employees cannot be removed (US-205).
- Added: table `Employee` with database rules and Row-Level Security (migration `employees`); six demo employees in the local seed.

### CR-0014 — In-app notifications (2026-12-15)

- Added: notification bell with unread count and a Notifications page; opening one marks it read and goes to its page (US-116).
- Added: notifications when you are added to an organisation, your roles change, your access is restored, or an administrator signs you out.
- Added: `notify()` for other modules, table `Notification` with Row-Level Security (migration `notifications`).
- Phase 5 (platform foundation) is complete for the MVP.

### CR-0013 — Code structure guide and folder grouping (2026-12-15)

- Added: `docs/03-architecture/code-structure.md`, a guided tour of the code, plus short READMEs in `src/`, `src/modules/` and `tests/`.
- Changed: public sign-in and password pages grouped in `src/app/(auth)/` (addresses unchanged).

### CR-0012 — See and end sessions (2026-12-15)

- Added: "My sessions" page (from your name in the header, or the home page) listing your open sessions with device, IP, sign-in time, last activity and organisation (US-110).
- Added: end one other session, or sign out all other sessions; your current session stays signed in.
- Added: administrators can sign a member out of their organisation on every device from the member page; other organisations are not affected.
- Added: audit events `auth.session_ended`, `auth.other_sessions_ended`, `user.sessions_ended`.

### CR-0011 — Suspend, reactivate and remove members (2026-12-15)

- Added: organisation administrators can suspend, reactivate or remove a member from the member page, with a required reason (US-121).
- Added: audit events `user.suspended`, `user.reactivated`, `user.removed`, shown in the member history and the audit log.
- Changed: a suspended or removed membership stops counting at once, even in an open session; the person goes back to choosing an organisation.
- Changed: when someone no longer belongs to any organisation, their sessions end as well as their unused links.

### CR-0010 — PostgreSQL Row-Level Security (2026-12-15)

- Added: Row-Level Security on every tenant-owned table; rows are visible only inside a transaction for their tenant (`withTenant`).
- Added: application database role `nexora_app` and login (`npm run db:app-user`); the app no longer connects as the schema owner.
- Added: documented system view (`systemDb`) for cross-tenant work, with a test limiting where it is used.
- Added: `docs/07-security/tenant-isolation.md` and database-level isolation tests.
- Changed: `DATABASE_URL` is now the application login; new `DATABASE_ADMIN_URL` for migrations. Existing checkouts: see the local setup guide.

### CR-0009 — Permission test matrix, tenant isolation tests and append-only audit (2026-12-15)

- Added: one access registry for every page, server action and API route; pages and actions call `requirePageAccess` / `requireActionAccess`.
- Added: tests that fail if a page or action is unregistered or skips its guard, and that run every page and action against every system role with real sign-ins.
- Added: cross-tenant test suite for every module, and a check that tenant pages never take the tenant id from input.
- Added: database trigger making audit events append-only (migration `audit_events_append_only`).
- Added: published route access matrix (`docs/07-security/route-access.md`) and a progress tracker in the master plan.
- Changed: permission-denied audit events name the page or action refused.
- Fixed: organisation service writes only its known fields, even if a caller passes extra properties.

### CR-0008 — Audit log viewer (2026-12-15)

- Added: "Audit log" page for people with `audit:read`, listing everything recorded for their organisation, newest first, 50 per page.
- Added: filters by date range, person (or System), action or whole area, record type and single record; filters stay in the address.
- Added: readable action names and change details ("field: before → after"), with links to a record's full history and its page.
- Fixed: header navigation no longer wraps on narrow screens.

### CR-0007 — Organisation profile, departments and locations (2026-12-15)

- Added: "Organisation" area with Profile, Departments and Locations tabs (view with `organisation:read`, edit with `organisation:manage`).
- Added: edit name, legal name, industry, country (ISO list) and time zone (IANA list) of the organisation.
- Added: departments with code, cost centre and nesting, shown as a tree; loops and duplicate names (any case) are refused; removal is blocked while sub-departments exist.
- Added: locations with address and country.
- Added: change history on each record and audit events `organisation.updated`, `department.*`, `location.*`.

### CR-0006 — Forgot password (2026-12-15)

- Added: "Forgot password?" on the sign-in page; reset links by email (single-use, 1 hour, max 3 per hour).
- Added: "your password was changed" email; reset ends all sessions and clears lockout.
- Added: audit events `auth.password_reset_requested` and `auth.password_reset`.
- Changed: set-up and reset links share one code path; using any link voids the person's other outstanding links.

### CR-0005 — App layout, user invitations and role assignment (2026-12-15)

- Added: shared header on every signed-in page with permission-filtered navigation, current organisation and sign-out.
- Added: People list, invite person (with roles), person page with role editing, re-send and cancel invitation.
- Added: protection for the last active Organisation Administrator.
- Added: server-side permission checks (`requireTenantPermission`) that return "not found" and audit `auth.permission_denied`.
- Changed: tenant-creation emails and invitation emails share one access-email module.

### CR-0004 — Tenant management for the platform super administrator (2026-12-15)

- Added: tenant list, create and detail screens under `/app/platform/tenants`, visible only to platform administrators.
- Added: creating a tenant sets up its organisation, system roles and first administrator, who gets a set-up link (or an access notice if they already use Nexora).
- Added: re-send set-up link; suspend and reactivate with a required reason, ending active sessions on suspension.
- Added: tenant history from the audit log (`platform.tenant_*` events).
- Changed: system-role set-up moved from the seed into a shared module used by tenant creation.

### CR-0003 — Sign-in, sessions and platform super administrator set-up (2026-12-15)

- Added: sign-in and sign-out with Argon2id passwords, 5-attempt lockout and server-side sessions (30-minute idle, 12-hour maximum).
- Added: single-use password set-up links; `npm run platform:bootstrap` to create the platform super administrator without handling their password.
- Added: organisation choice for users who belong to several tenants.
- Added: Gmail SMTP email sending, with log fallback when not configured.
- Added: audit events for every sign-in, failure, lockout, sign-out, password set and tenant switch.
- Added: `AuthToken` table (migration `add_auth_tokens`); demo admin login for local development.
- Changed: two-step login moved to a later release (product owner decision).

### CR-0002 — Remove unused services; change documentation process; GitHub (2026-12-15)

- Removed: Redis service (returns when background jobs are built), unused starter images, optional Prisma AI-assistant guide folders.
- Added: change-record process and template (`docs/changes/`), personas, non-functional requirements, user stories for EPIC-00 and EPIC-01, `CLAUDE.md` project rules.
- Repository now stored at <https://github.com/Bramman18/ITSM>.

### CR-0001 — Project foundation (2026-12-15)

- Added: Next.js 16, React 19, TypeScript strict, Tailwind CSS 4.
- Added: Docker Compose for local PostgreSQL 17 (port 5434).
- Added: Prisma 7 with the PostgreSQL driver adapter; validated environment configuration.
- Added: schema `init_platform_foundation` — Tenant, Organisation, Department, Location, User, Membership, Session, Permission, Role, RolePermission, MembershipRole, AuditEvent.
- Added: permission catalogue and seven system roles; development seed with demo tenant "ABC Technologies".
- Added: `GET /api/health`; ESLint, Prettier, Vitest, GitHub Actions CI.
- Added: documentation structure, product docs, ADR-0001 to ADR-0004.
