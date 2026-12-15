# CR-0001: Project foundation

| Field        | Value                                            |
| ------------ | ------------------------------------------------ |
| Date         | 2026-12-15                                       |
| Type         | Infrastructure                                   |
| Phase        | Phase 4 – Development environment and foundation |
| User stories | US-001, US-002, US-003, US-004                   |
| Status       | Done                                             |

## 1. Summary

Created the Nexora codebase: a Next.js web application with a PostgreSQL database run in Docker, the first database schema for tenancy, identity, roles and audit, demo data, a health endpoint, automated quality checks and the documentation structure.

## 2. Reason

Master plan Phase 4: a developer must be able to clone the project and run it from documented steps before business features are built.

## 3. Scope

- **In scope:** application scaffold, local database, schema for Phase 5 tables, seed data, health check, lint/format/type/test tooling, CI workflow, documentation structure, architecture decisions.
- **Out of scope:** sign-in, user interface for administration, any business module features.

## 4. Changes made

| Area                           | Change                                                                                                                                                                                                               |
| ------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Database                       | Migration `init_platform_foundation`: Tenant, Organisation, Department, Location, User, Membership, Session, Permission, Role, RolePermission, MembershipRole, AuditEvent. Seed with demo tenant "ABC Technologies". |
| Backend / API                  | `GET /api/health`; validated environment config (`src/server/env.ts`); shared database client (`src/server/db.ts`); permission catalogue and 7 system roles.                                                         |
| UI                             | Nexora home page.                                                                                                                                                                                                    |
| Configuration / infrastructure | Next.js 16, React 19, TypeScript strict, Tailwind 4, Prisma 7.10.1 (pinned stable), Docker Compose (Postgres on host port 5434), ESLint, Prettier, Vitest, GitHub Actions CI.                                        |
| Documentation                  | README, CONTRIBUTING, CHANGELOG, `docs/` structure, ADR-0001 to ADR-0004, database overview, RBAC matrix, local setup guide.                                                                                         |

## 5. Acceptance criteria and verification

| Story  | Criterion                            | How verified                                                         | Result                      |
| ------ | ------------------------------------ | -------------------------------------------------------------------- | --------------------------- |
| US-001 | App runs from documented steps       | Manual: compose up, migrate, seed, dev server; home page loads       | Pass                        |
| US-002 | Health returns 200 with database ok  | Manual: `/api/health` → `{"status":"ok","checks":{"database":"ok"}}` | Pass                        |
| US-003 | Migrations apply; seed is repeatable | Manual: migrate dev + seed; CI runs `db:deploy` + seed on clean DB   | Pass (CI first run on push) |
| US-004 | Checks pass                          | format:check, lint, typecheck, 7 unit tests, production build        | Pass                        |

## 6. Security review

- `.env` is git-ignored; only `.env.example` with development-only values is committed.
- Database client and env modules import `server-only`, so they cannot be bundled into the browser.
- The health endpoint reveals no version or configuration details and is not cached.
- Sessions store only a token hash (schema design; sign-in not yet built).
- `npm audit` reports 3 high-severity findings in `effect`, used only by the Prisma CLI (a development tool not shipped with the app). The suggested fix downgrades Prisma to v6, so it is accepted for now and rechecked on each Prisma update.

## 7. Database migration

`20261215052904_init_platform_foundation` — first migration, creates all tables. No existing data.

## 8. Rollback

Not applicable (first version). Locally: `npm run db:reset` recreates the database.

## 9. Follow-ups

- Authentication and sessions (US-106, US-107).
- Row-Level Security for tenant isolation (US-114).
