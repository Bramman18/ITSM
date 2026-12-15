# Changelog

All notable changes to Nexora are recorded here. Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/); versions follow [Semantic Versioning](https://semver.org/). Each entry names its change record in [`docs/changes/`](docs/changes/).

## [Unreleased]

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
