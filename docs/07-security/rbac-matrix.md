# RBAC matrix

Source of truth: [`src/modules/platform/rbac/catalogue.ts`](../../src/modules/platform/rbac/catalogue.ts). Update this table when the catalogue changes.

| Permission               | Org Admin | IT Admin | IAM Admin | Security Analyst | Manager | Auditor | Employee |
| ------------------------ | :-------: | :------: | :-------: | :--------------: | :-----: | :-----: | :------: |
| organisation:read        |     ✓     |    ✓     |     ✓     |        ✓         |    ✓    |    ✓    |          |
| organisation:manage      |     ✓     |          |           |                  |         |         |          |
| user:read                |     ✓     |    ✓     |     ✓     |                  |         |    ✓    |          |
| user:manage              |     ✓     |          |           |                  |         |         |          |
| role:read                |     ✓     |          |           |                  |         |    ✓    |          |
| role:manage              |     ✓     |          |           |                  |         |         |          |
| audit:read               |     ✓     |          |           |        ✓         |         |    ✓    |          |
| employee:read            |     ✓     |    ✓     |     ✓     |        ✓         |    ✓    |    ✓    |          |
| employee:manage          |     ✓     |          |           |                  |         |         |          |
| application:read         |     ✓     |    ✓     |     ✓     |                  |    ✓    |    ✓    |    ✓     |
| application:manage       |     ✓     |          |     ✓     |                  |         |         |          |
| access_request:create    |     ✓     |    ✓     |     ✓     |                  |    ✓    |         |    ✓     |
| access_request:approve   |     ✓     |          |     ✓     |                  |    ✓    |         |          |
| access_request:provision |     ✓     |          |     ✓     |                  |         |         |          |
| asset:read               |     ✓     |    ✓     |           |        ✓         |    ✓    |    ✓    |          |
| asset:manage             |     ✓     |    ✓     |           |                  |         |         |          |
| dashboard:read           |     ✓     |    ✓     |     ✓     |        ✓         |    ✓    |    ✓    |          |

Notes:

- Permissions are necessary but not sufficient. Record-level rules apply on top, e.g. a Manager may approve only requests from their own reports or for applications they own; an Employee sees only their own requests and assets.
- **Access administrators** hold both `access_request:approve` and `access_request:provision`. They decide requests nobody else can and may step in, but never decide on their own (US-212). They also start and close access reviews (US-214, US-216).
- **Own equipment** (US-305) needs no permission: it is found through the person's own account. `asset:read` shows the whole register, costs included.
- **Checklist teams** (US-220) follow permissions: `employee:manage` for people administrators, `asset:manage` for IT, `access_request:provision` for the access team. Tasks nobody else can do go to the people administrators, and nobody does tasks about themselves.
- Platform super administrators (`User.isPlatformAdmin`) act outside tenant RBAC and every such action is audited.
