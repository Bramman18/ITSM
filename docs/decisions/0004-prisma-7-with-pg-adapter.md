# ADR-0004: Prisma 7 with the PostgreSQL driver adapter

- **Status:** Accepted
- **Date:** 2026-12-15

## Decision

- Use Prisma ORM 7.10.x (stable). The CLI's npm `latest` tag pointed to an 8.0 release candidate at the time; we pin `prisma` and `@prisma/client` to the same stable version.
- Use the new `prisma-client` generator with output in `src/generated/prisma` (git-ignored; generated on `npm install`).
- Connect through `@prisma/adapter-pg` (node-postgres).
- Configuration lives in `prisma.config.ts`, which reads `DATABASE_URL` from `.env`.
- Migrations are created with `prisma migrate dev` locally and applied with `prisma migrate deploy` in CI and production.

## Consequences

- Upgrading Prisma is a deliberate change: bump both packages together and run the full test suite.
