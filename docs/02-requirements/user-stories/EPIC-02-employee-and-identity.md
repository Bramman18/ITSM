# EPIC-02: Employee and identity management

Phase 6 of the [master plan](../../01-product/development-master-plan.md): employee records, reporting lines, the application catalogue, access requests, approvals and access reviews. Employee records, department and location assignment and reporting lines are built in CR-0015, and the application catalogue with owners in CR-0016; the access request stories will be added as they are planned.

Employees are the organisation's staff records. They are separate from Nexora sign-in accounts (people in "People"): most employees will never sign in, and a sign-in account may belong to several organisations (ADR-0003). Linking an employee to their sign-in account comes with self-service.

---

## US-201 Create and edit employee records

**As an** organisation administrator, **I want** to record each employee with their employee ID, name, contact, job, department, location and start date, **so that** Nexora knows who works here and can map access and assets to them.

- Priority: MVP · Status: **Done** (CR-0015)

Acceptance criteria:

1. With `employee:manage` I can add an employee with: employee ID (required, unique in the organisation), first and last name (required), work email (optional, valid and unique in the organisation), job title, employment type (full-time, part-time, contractor, intern), start date (required), department, location and manager.
2. I can edit every field later. Unknown fields sent with the form are ignored.
3. Department, location and manager must belong to my organisation; anything else is refused as not found.
4. Every addition and change is audited (`employee.created`, `employee.updated`) with the values before and after, and shown as history on the employee.
5. Employee records are tenant data: other organisations cannot see or change them (Row-Level Security).

## US-202 Find employees

**As anyone with** `employee:read`, **I want** to list and search employees, **so that** I can find a person quickly in a large organisation.

- Priority: MVP · Status: **Done** (CR-0015)

Acceptance criteria:

1. The Employees page lists employees by name, 50 per page, with employee ID, job title, department, manager and status.
2. I can search by name, employee ID, work email or job title, and filter by status and department. Filters stay in the address so a search can be shared or bookmarked.
3. By default exited employees are hidden; a filter shows them.
4. Each row opens the employee's page, which shows all details, their direct reports and the change history.

## US-203 Employee status and exit

**As an** organisation administrator, **I want** to mark employees as on leave or exited with an exit date, **so that** records stay accurate without deleting history.

- Priority: MVP · Status: **Done** (CR-0015)

Acceptance criteria:

1. Status is Active, On leave or Exited. Exited needs an exit date, which cannot be before the start date; other statuses have no exit date.
2. An employee who still manages active or on-leave employees cannot be exited until their reports have a new manager. The message says how many reports remain.
3. Employee records are never deleted from the application; exiting keeps the full history. (Mistaken records can be exited with a note in the history; deletion for data-protection requests is a later, audited platform function.)
4. Status changes are audited like other changes.

## US-204 Reporting lines

**As an** organisation administrator, **I want** to record each employee's manager, **so that** approvals and reviews can be routed to the right person later.

- Priority: MVP · Status: **Done** (CR-0015)

Acceptance criteria:

1. An employee's manager is another employee of the same organisation who has not exited.
2. Nobody can be their own manager, and reporting lines cannot form a loop (A manages B manages A), even when two administrators save at the same time.
3. The employee page lists direct reports; the list page shows each employee's manager.

## US-205 Department and location removal respects employees

**As an** organisation administrator, **I want** Nexora to stop me removing a department or location that employees are still assigned to, **so that** no employee is left pointing at something that no longer exists.

- Priority: MVP · Status: **Done** (CR-0015)

Acceptance criteria:

1. Removing a department or location with employees assigned (including exited ones, whose history refers to it) is refused, with the number of employees.
2. This completes the employee part of US-104 criterion 3; the asset part follows with asset management.

## US-206 Application catalogue

**As an** IAM administrator, **I want** to record every application the organisation uses, **so that** access to each one can be requested, approved and reviewed.

- Priority: MVP · Status: **Done** (CR-0016)

Acceptance criteria:

1. With `application:manage` I can add an application with: name (required, unique in the organisation whatever the capitals), description, category, vendor, web address, criticality (low, medium, high, critical), owner and backup owner.
2. I can edit every field later. Unknown fields sent with the form are ignored. A web address must start with `https://` or `http://`.
3. An application no longer in use is marked Retired, never deleted, and can be made active again.
4. Every addition and change is audited (`application.created`, `application.updated`) and shown as history to people with `application:manage` or `audit:read`.
5. Applications are tenant data: other organisations cannot see or change them (Row-Level Security).

## US-207 Find applications

**As anyone with** `application:read`, including every employee who signs in, **I want** to browse and search the catalogue, **so that** I can find the application I need and who is responsible for it.

- Priority: MVP · Status: **Done** (CR-0016)

Acceptance criteria:

1. The Applications page lists applications by name, 50 per page, with category, owner, criticality and status. Retired ones are hidden unless I choose to see them.
2. I can search by name, vendor or description, and filter by category, status and "no owner". Filters stay in the address.
3. Owners' names are shown to everyone who can read the catalogue; links to employee records appear only with `employee:read`.

## US-208 Application owners

**As an** IAM administrator, **I want** to make an employee responsible for each application, with an optional backup, **so that** access decisions have a clear owner.

- Priority: MVP · Status: **Done** (CR-0016)

Acceptance criteria:

1. Owner and backup owner are different employees of my organisation. A backup needs an owner.
2. An active application cannot have an owner or backup who has left. A retired application keeps the names it had.
3. An employee who owns or backs up active applications cannot be marked as left until those are reassigned. The message says how many.
4. Applications without an owner are marked and can be filtered. The employee page lists the applications a person is responsible for.
