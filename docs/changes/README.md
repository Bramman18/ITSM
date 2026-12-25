# Change records

Every change to Nexora — feature, fix, configuration, infrastructure or documentation process — gets a **change record (CR)** in this folder, written in the same commit as the change.

## Rules

1. Copy [`_template.md`](_template.md) to `CR-NNNN-short-name.md` using the next number.
2. Link every user story the change implements or affects (`US-NNN`). If no story exists yet, write it first in [`../02-requirements/user-stories/`](../02-requirements/user-stories/).
3. Fill in every section. Write "None" rather than deleting a section.
4. Add a line to [`CHANGELOG.md`](../../CHANGELOG.md) that names the CR.
5. Add the CR to the index below.
6. Commit with a message that starts with the CR number, e.g. `CR-0003 feat(auth): password sign-in`, and push to GitHub.

## Index

| CR                                                   | Title                                                                | Date       | Stories                                | Status |
| ---------------------------------------------------- | -------------------------------------------------------------------- | ---------- | -------------------------------------- | ------ |
| [CR-0001](CR-0001-project-foundation.md)             | Project foundation                                                   | 2026-12-15 | US-001, US-002, US-003, US-004         | Done   |
| [CR-0002](CR-0002-cleanup-and-change-process.md)     | Remove unused services; change documentation process; GitHub         | 2026-12-15 | US-005, US-006                         | Done   |
| [CR-0003](CR-0003-sign-in-and-super-admin.md)        | Sign-in, sessions and platform super administrator set-up            | 2026-12-15 | US-106, US-107, US-108, US-117, US-118 | Done   |
| [CR-0004](CR-0004-tenant-management.md)              | Tenant management for the platform super administrator               | 2026-12-15 | US-101, US-102                         | Done   |
| [CR-0005](CR-0005-layout-invitations-roles.md)       | App layout, user invitations and role assignment                     | 2026-12-15 | US-105, US-111, US-119                 | Done   |
| [CR-0006](CR-0006-forgot-password.md)                | Forgot password (self-service reset)                                 | 2026-12-15 | US-120                                 | Done   |
| [CR-0007](CR-0007-organisation-structure.md)         | Organisation profile, departments and locations                      | 2026-12-15 | US-103, US-104                         | Done   |
| [CR-0008](CR-0008-audit-log-viewer.md)               | Audit log viewer                                                     | 2026-12-15 | US-115                                 | Done   |
| [CR-0009](CR-0009-access-matrix-and-isolation.md)    | Permission test matrix, tenant isolation tests and append-only audit | 2026-12-15 | US-113, US-114                         | Done   |
| [CR-0010](CR-0010-row-level-security.md)             | PostgreSQL Row-Level Security                                        | 2026-12-15 | US-114                                 | Done   |
| [CR-0011](CR-0011-suspend-remove-members.md)         | Suspend, reactivate and remove members                               | 2026-12-15 | US-121                                 | Done   |
| [CR-0012](CR-0012-my-sessions.md)                    | See and end sessions                                                 | 2026-12-15 | US-110                                 | Done   |
| [CR-0013](CR-0013-code-structure-guide.md)           | Code structure guide and folder grouping                             | 2026-12-15 | US-007                                 | Done   |
| [CR-0014](CR-0014-in-app-notifications.md)           | In-app notifications                                                 | 2026-12-15 | US-116                                 | Done   |
| [CR-0015](CR-0015-employee-records.md)               | Employee records                                                     | 2026-12-16 | US-201 to US-205                       | Done   |
| [CR-0016](CR-0016-application-catalogue.md)          | Application catalogue and owners                                     | 2026-12-24 | US-206 to US-208                       | Done   |
| [CR-0017](CR-0017-tenant-features.md)                | Features and options per customer                                    | 2026-12-24 | US-122, US-123                         | Done   |
| [CR-0018](CR-0018-access-requests.md)                | Access requests and approvals                                        | 2026-12-24 | US-209 to US-213                       | Done   |
| [CR-0019](CR-0019-access-reviews.md)                 | Periodic access reviews                                              | 2026-12-24 | US-214 to US-216                       | Done   |
| [CR-0020](CR-0020-csv-import.md)                     | CSV import of employees and existing access                          | 2026-12-25 | US-217, US-218                         | Done   |
| [CR-0021](CR-0021-joining-and-leaving-checklists.md) | Checklists for joining, changing job and leaving                     | 2026-12-25 | US-219, US-220, US-221                 | Done   |
| [CR-0022](CR-0022-it-assets.md)                      | Register of IT equipment                                             | 2026-12-26 | US-301 to US-305                       | Done   |
| [CR-0023](CR-0023-asset-import.md)                   | Import of existing equipment                                         | 2026-12-26 | US-306                                 | Done   |
| [CR-0024](CR-0024-software-licences.md)              | Software licences                                                    | 2026-12-26 | US-307, US-308, US-309                 | Done   |
| [CR-0025](CR-0025-new-design.md)                     | New design with a grouped menu                                       | 2026-12-26 | US-124, US-125, US-126                 | Done   |
