# Contributing to Nexora

## Documentation for every change

Every change needs linked user stories, a change record in [`docs/changes/`](docs/changes/) and a `CHANGELOG.md` entry, in the same commit. Full rules: [`CLAUDE.md`](CLAUDE.md) and [`docs/changes/README.md`](docs/changes/README.md).

## Workflow

1. Branch from `main`: `feature/<short-name>`, `fix/<short-name>`, `docs/<short-name>`.
2. Keep each change to one feature or fix.
3. Before pushing, run: `npm run lint`, `npm run typecheck`, `npm run format:check`, `npm test`.
4. Open a pull request. CI must pass and the change must be reviewed before merging.
5. `main` is protected; never push directly to it.

## Commit messages

Use [Conventional Commits](https://www.conventionalcommits.org/): `feat(assets): add warranty fields`, `fix(auth): ...`, `docs: ...`, `chore: ...`, `test: ...`.

## Definition of done

A feature is complete only when (master plan §7):

- requirement, user story and acceptance criteria are documented;
- database changes are made through a Prisma migration;
- authorisation is enforced **server-side** and every tenant-owned query is scoped by `tenantId`;
- important actions write an `AuditEvent`;
- unit tests (and integration tests where relevant) are written and pass;
- security implications are reviewed;
- documentation in `docs/` is updated, and significant decisions are recorded as an ADR in `docs/decisions/`.

## Code standards

Where code goes and the conventions modules follow: [code structure](docs/03-architecture/code-structure.md).

- TypeScript strict mode; no `any` without a comment explaining why.
- Validate all external input (request bodies, query strings, integration payloads) with Zod.
- Business logic lives in `src/modules/<module>/`, not in route handlers or React components.
- Server-only code imports `server-only` so it can never be bundled into the browser.
- Never commit secrets. `.env` is git-ignored; add new variables to `.env.example` and `src/server/env.ts`.

## Database changes

1. Edit `prisma/schema.prisma`.
2. `npm run db:migrate -- --name <what_changed>` — review the generated SQL in `prisma/migrations/`.
3. Commit the schema and the migration together.
4. Never edit a migration that has already been merged.
