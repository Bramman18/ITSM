# EPIC-02: Employee and identity management

Phase 6 of the [master plan](../../01-product/development-master-plan.md): employee records, reporting lines, the application catalogue, access requests, approvals and access reviews. Employee records, department and location assignment and reporting lines are built in CR-0015, and the application catalogue with owners in CR-0016, and access requests with approvals in CR-0018, access reviews in CR-0019, and CSV import in CR-0020.

Employees are the organisation's staff records. They are separate from Nexora sign-in accounts (people in "People"): most employees will never sign in, and a sign-in account may belong to several organisations (ADR-0003). An employee who does sign in is linked to their account (US-209).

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

## US-209 Link employees to sign-in accounts

**As an** organisation administrator, **I want** to connect an employee record to the person's sign-in account, **so that** Nexora knows who is asking for access and who their manager is.

- Priority: MVP · Status: **Done** (CR-0018)

Acceptance criteria:

1. With `employee:manage` and `user:manage` I can choose, change or remove the sign-in account on an employee's page. Only members of my organisation can be chosen.
2. One account belongs to at most one employee, and one employee has at most one account.
3. The Employees page tells me how many employees have the same work email as an unlinked account, and links them all with one button. Nothing is linked without me.
4. Removing a member from the organisation removes the link. Linking and unlinking by an administrator is audited and shown in the employee's history.
5. If an employee has left but their account can still sign in, their page warns me.

## US-210 Access policy per application

**As an** IAM administrator, **I want** to decide for each application whether it can be requested and who approves, **so that** sensitive applications get more control than simple ones.

- Priority: MVP · Status: **Done** (CR-0018)

Acceptance criteria:

1. With `application:manage` I choose: can be requested; manager approves; application owner approves. New applications can be requested and need both.
2. If neither approval applies, an access administrator approves. No request is ever approved without a person.
3. A policy change applies to new requests; requests already sent keep their steps.
4. Changes are audited and shown in the application's history.

## US-211 Request access to an application

**As an** employee, **I want** to request access to an application and follow the request, **so that** I get what I need without chasing people.

- Priority: MVP · Status: **Done** (CR-0018)

Acceptance criteria:

1. With `access_request:create`, and an account linked to my employee record, I can request any active, requestable application, giving a reason.
2. I cannot request an application I already have or have already asked for, even by sending twice at once.
3. I see my requests with their approval status and, separately, whether access has been given.
4. I can cancel my request until access is given.
5. I cannot see other people's requests unless I approve or administer them.

## US-212 Approve or reject requests

**As a** manager or application owner, **I want** to approve or reject requests that concern me, **so that** only people who need access get it.

- Priority: MVP · Status: **Done** (CR-0018)

Acceptance criteria:

1. The manager decides first, then the application's owner or backup owner. Each is notified when it is their turn. Someone who is both decides once.
2. Deciding needs `access_request:approve` and being the current manager or owner. If managers or owners change, the new ones decide.
3. Nobody can decide on their own request.
4. Rejecting needs a comment, ends the request and tells the employee why.
5. Access administrators (`access_request:approve` and `access_request:provision`) can decide when nobody else can, or step in for someone. Both need a comment and are marked as such.
6. Every decision is audited with who, when and the comment.

## US-213 Give and remove access

**As an** IAM administrator, **I want** a list of access to give and to remove, **so that** approved requests are carried out and nothing is left behind when people leave.

- Priority: MVP · Status: **Done** (CR-0018)

Acceptance criteria:

1. Approved requests appear under "To give" for people with `access_request:provision`. Giving access is recorded separately from the approval, with who, when and an optional note.
2. Given access can be recorded as removed, with a reason. The employee is told both times and can request again afterwards.
3. An approved request that will not be carried out can be cancelled with a reason.
4. When an employee is marked as left, their open requests are cancelled and access they still have appears under "To remove"; access administrators are notified.
5. All requests can be searched by employee or application, and are never deleted.

## US-214 Start a periodic access review

**As an** IAM administrator, **I want** to ask managers or application owners who still needs their access, **so that** access that is no longer needed is found and we can show auditors that we check.

- Priority: MVP · Status: **Done** (CR-0019)

Acceptance criteria:

1. Access administrators (`access_request:approve` and `access_request:provision`) start a review with a name, a due date, all applications or one, and who confirms: the employee's manager, the application's owner, or access administrators. Only what the organisation has is offered.
2. The review covers all access recorded as given at that moment, except access already waiting to be removed or already in another open review. A review without any access is refused.
3. Everyone who has something to confirm gets one notification. Access nobody can confirm goes to the access administrators.
4. A review can repeat every 3, 6 or 12 months. After it is closed, the reviews page shows when the next one is due and starts it with the same settings.
5. Reviews are an option of access requests that can be switched off per customer.

## US-215 Confirm who still needs access

**As a** manager or application owner, **I want** to go through the access I am responsible for and choose keep or remove, **so that** people have only what they need.

- Priority: MVP · Status: **Done** (CR-0019)

Acceptance criteria:

1. I see only the access I am asked to confirm, with the employee, the application, why it was requested and since when they have it. I can decide on many at once and add comments.
2. Nobody can confirm their own access, administrators included.
3. Access administrators can step in for someone, with a comment; this is marked. They do not need a comment where nobody else can decide.
4. "Remove" puts the access on the "To remove" list and notifies the people who remove access. I can change my mind until the access has been removed or the review has ended.
5. If someone else decided in the meantime, my form does not overwrite their decision.
6. Access of someone who has left, or to a retired application, cannot be kept.
7. Every decision is audited with who, when and the comment, and shown on the access request.

## US-216 Finish an access review

**As an** IAM administrator, **I want** to follow a review and close it, **so that** nothing stays unconfirmed.

- Priority: MVP · Status: **Done** (CR-0019)

Acceptance criteria:

1. I see how many are kept, to be removed and undecided, who still has to decide, and whether the review is overdue.
2. Closing marks everything undecided as "not confirmed" and puts it on the "To remove" list. I must confirm this, seeing how many it concerns.
3. A review started by mistake can be cancelled with a reason. Decisions already made stay; undecided access is left as it is.
4. Closed and cancelled reviews cannot be changed and are never deleted.

## US-217 Import employees from a spreadsheet

**As an** organisation administrator, **I want** to load our staff list from a CSV file, **so that** I do not have to type every employee.

- Priority: MVP · Status: **Done** (CR-0020)

Acceptance criteria:

1. With `employee:manage` I choose a CSV file or paste its text. Files separated by commas, semicolons or tabs work, as do files saved by Excel. I can download an example.
2. Employee ID, first name, last name and start date are required; work email, job title, employment type, status, exit date, department, location and the manager's employee ID are optional. Columns are found by their heading, in any order; unknown columns are named and ignored.
3. I say how dates are written in the file. Nexora never guesses between day/month and month/day.
4. The file is checked first and nothing is saved. I see how many employees will be added, and every problem with its row and column. I can correct the text on the page and check again.
5. The same rules apply as when adding one employee, including reporting loops. A manager may be in the file or already in Nexora.
6. All rows are saved or none. Employees whose ID already exists are skipped and never changed, so importing the same file twice is harmless.
7. With `organisation:manage` I can let the import add departments and locations that do not exist yet; otherwise an unknown one is a problem.
8. Every added employee, department and location is audited. A file has at most 2,000 rows.
9. Importing is an option that can be switched off per customer.

## US-218 Record access people already have

**As an** IAM administrator, **I want** to load the access people had before Nexora, **so that** "Who has access" is complete and access reviews cover everyone.

- Priority: MVP · Status: **Done** (CR-0020)

Acceptance criteria:

1. Access administrators (`access_request:approve` and `access_request:provision`) import a CSV file with employee ID and application, and optionally since when and a note. It is checked first, as in US-217, and saved completely or not at all.
2. The employee and the application must exist. Access or an open request that is already recorded is skipped.
3. The access is shown as existing access, not as approved: nobody approved it in Nexora.
4. It can be reviewed and removed like any other access. Access of people who have left, or to retired applications, appears under "To remove" at once.
5. Every record is audited, marked when it is the administrator's own access. Employees are not notified.
6. This is an option that can be switched off per customer.

## US-219 Checklists for joining, moving and leaving

**As an** organisation administrator, **I want** a checklist when somebody joins, changes job or leaves, **so that** nothing is forgotten, such as a laptop or access that must be removed.

- Priority: MVP · Status: **Done** (CR-0021)

Acceptance criteria:

1. With `employee:manage` I start a joining, moving or leaving checklist from an employee's page, for a date (first day, day of the change, last working day). A leaving checklist can be started before the employee leaves.
2. When adding an employee I choose whether the joining checklist starts. Importing employees starts none.
3. Marking an employee as left starts the leaving checklist, unless one is open or was completed in the last 90 days. Open joining and moving checklists are cancelled.
4. If somebody marked as left comes back, their open leaving checklist is cancelled.
5. An employee has at most one open checklist of each kind.
6. A checklist ends by itself when no task is open. I can cancel one with a reason.
7. The page of a leaving checklist shows what is still open in Nexora: application access, a sign-in account, direct reports.
8. Starting, completing and cancelling are audited. This is an option that can be switched off per customer.

## US-220 My checklist tasks

**As a** manager or member of the IT team, **I want** to see what I have to do for people who join, move or leave, **so that** it is done on time.

- Priority: MVP · Status: **Done** (CR-0021)

Acceptance criteria:

1. Every task belongs to the employee's manager, the people administrators (`employee:manage`), the IT team (`asset:manage`) or the access team (`access_request:provision`). When nobody in that role can act, it goes to the people administrators.
2. I am notified once when a checklist with tasks for me starts. I see my open tasks in one list, soonest first, with overdue ones marked, and a link on the home page.
3. I mark a task as done, or as not needed with a reason. I can open it again.
4. Any member of the team can do a team's task. People administrators can do every task.
5. Nobody can do tasks in their own checklist, administrators included.
6. I can open a checklist only if I have a task in it or am a people administrator.
7. If somebody else changed the task in the meantime, my click does not overwrite it. Every change is audited.

## US-221 Our own checklists

**As an** organisation administrator, **I want** to change the tasks of each checklist, **so that** they match how we work.

- Priority: MVP · Status: **Done** (CR-0021)

Acceptance criteria:

1. Every organisation starts with ready-made tasks for joining, moving and leaving.
2. With `employee:manage` I add, change and remove tasks: what to do, who does it and how many days before or after the date it is due. A checklist has 1 to 30 tasks.
3. A change applies to checklists started afterwards; running ones stay as they are.
4. I can go back to the ready-made tasks.
5. Changes are audited. This is an option that can be switched off per customer; the ready-made tasks are used then.
