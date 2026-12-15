# EPIC-00: Development foundation

Phase 4 of the [master plan](../../01-product/development-master-plan.md). Enabler stories for the people who build and operate Nexora.

---

## US-001 Run Nexora locally from documented steps

**As a** developer, **I want** to clone the repository and start Nexora with a few documented commands, **so that** I can work on it without guesswork.

- Priority: MVP · Status: **Done** (CR-0001)

Acceptance criteria:

1. The README and `docs/09-devops-deployment/local-development.md` list the prerequisites and the setup commands.
2. `docker compose up -d` starts a healthy PostgreSQL database.
3. `npm install`, `npm run db:migrate`, `npm run db:seed` and `npm run dev` complete without errors on Windows 11.
4. `http://localhost:3000` shows the Nexora home page.

## US-002 Check application health

**As an** operator, **I want** a health endpoint that reports whether the database is reachable, **so that** load balancers and deployment checks can detect a broken instance.

- Priority: MVP · Status: **Done** (CR-0001)

Acceptance criteria:

1. `GET /api/health` returns HTTP 200 with `status: "ok"` when the database answers.
2. It returns HTTP 503 with `status: "degraded"` when the database is unreachable.
3. The response is never cached and reveals no version or configuration details.

## US-003 Versioned database schema

**As a** developer, **I want** schema changes managed as migrations with a repeatable seed, **so that** every environment has the same database structure.

- Priority: MVP · Status: **Done** (CR-0001)

Acceptance criteria:

1. The schema is defined in `prisma/schema.prisma` and every change produces a committed migration.
2. `npm run db:deploy` applies all migrations to an empty database.
3. The seed can run repeatedly without creating duplicates.

## US-004 Automated quality checks

**As a** developer, **I want** formatting, linting, type checking, tests and a production build to run automatically on every push, **so that** broken code is caught before release.

- Priority: MVP · Status: **Done** (CR-0001)

Acceptance criteria:

1. `npm run format:check`, `lint`, `typecheck` and `test` pass locally.
2. The GitHub Actions workflow runs all checks, applies migrations to a clean database, seeds it and builds the app.

## US-005 Keep the local environment lean

**As a** developer on a single laptop, **I want** only the services the current features need to run, **so that** the machine stays fast and there is less to maintain.

- Priority: MVP · Status: **Done** (CR-0002)

Acceptance criteria:

1. Docker Compose starts only PostgreSQL until a feature needs another service.
2. Unused starter files are removed from the repository.

## US-006 Traceable, documented changes stored on GitHub

**As the** product owner, **I want** every change documented with its user stories and pushed to the GitHub repository, **so that** I can see what changed, why, and restore any earlier version.

- Priority: MVP · Status: **Done** (CR-0002)

Acceptance criteria:

1. Every change has a change record in `docs/changes/` that links its user stories.
2. `CHANGELOG.md` names the change record.
3. Each change is committed with the CR number in the message and pushed to `https://github.com/Bramman18/ITSM`.

## US-007 Code that newcomers can find their way around

**As the** product owner, **I want** the code organised and explained so that anyone opening the repository understands it quickly, **so that** new developers, reviewers and auditors can work with it without a walkthrough.

- Priority: MVP · Status: **Done** (CR-0013)

Acceptance criteria:

1. One guide explains the folders, the path of a request (screen → module → database), what each module does, the file conventions and where a new feature's pieces go (`docs/03-architecture/code-structure.md`).
2. The main folders (`src/`, `src/modules/`, `tests/`) each have a short README pointing to that guide, and the root README shows the layout.
3. Folders are grouped by purpose: public sign-in and password pages sit together in `src/app/(auth)/`, without changing any web address.
4. Tests keep working after reorganisation: the access registry tests understand grouping folders.
