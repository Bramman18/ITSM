# Nexora

Unified IT, identity and cybersecurity management platform — a multi-tenant enterprise SaaS that brings together organisation management, identity and access governance, IT asset management, ITSM, CMDB and cybersecurity intelligence.

- Product description: [docs/01-product/product-description.md](docs/01-product/product-description.md)
- Development master plan: [docs/01-product/development-master-plan.md](docs/01-product/development-master-plan.md)
- Architecture decisions: [docs/decisions/](docs/decisions/)

## Tech stack

| Layer         | Technology                                             |
| ------------- | ------------------------------------------------------ |
| Web app & API | Next.js 16 (App Router), React 19, TypeScript (strict) |
| Styling       | Tailwind CSS 4                                         |
| Database      | PostgreSQL 17 via Prisma 7 (`@prisma/adapter-pg`)      |
| Cache / jobs  | Redis 7 — added later, when background jobs are built  |
| Validation    | Zod                                                    |
| Tests         | Vitest (unit), Playwright (e2e — later)                |
| Local infra   | Docker Compose                                         |

## Quick start (Windows / PowerShell)

Prerequisites: Node.js 24+, npm 11+, Docker Desktop running.

```powershell
Copy-Item .env.example .env      # first time only
docker compose up -d             # Postgres on localhost:5434
npm install                      # also generates the Prisma client
npm run db:migrate               # apply migrations
npm run db:seed                  # demo tenant "ABC Technologies"
npm run dev                      # http://localhost:3000
```

Check it works: open <http://localhost:3000/api/health> — expect `{"status":"ok", ...}`.

Full guide: [docs/09-devops-deployment/local-development.md](docs/09-devops-deployment/local-development.md).

## Scripts

| Script                            | Purpose                                                     |
| --------------------------------- | ----------------------------------------------------------- |
| `npm run dev`                     | Start the dev server                                        |
| `npm run build` / `npm start`     | Production build / run                                      |
| `npm run lint`                    | ESLint                                                      |
| `npm run format` / `format:check` | Prettier                                                    |
| `npm run typecheck`               | TypeScript check                                            |
| `npm test`                        | Unit tests (Vitest)                                         |
| `npm run db:migrate`              | Create/apply migrations in development                      |
| `npm run db:deploy`               | Apply migrations (CI / production)                          |
| `npm run db:seed`                 | Seed development data                                       |
| `npm run db:studio`               | Browse the database in Prisma Studio                        |
| `npm run db:reset`                | **Drop** and recreate the local database, then seed         |
| `npm run platform:bootstrap`      | Create a platform super administrator (sends a set-up link) |

## Project structure

```
prisma/                 database schema, migrations, development seed
src/
  app/                  screens and server actions, arranged like the web addresses
    (auth)/             sign-in and password pages (public)
    app/                the signed-in application (/app/...)
  modules/platform/     business rules: auth, rbac, tenants, users, organisation, audit
  server/               shared infrastructure: database, settings, email
  components/           reusable UI pieces
tests/integration/      real services against the real database
scripts/                command-line tools
docs/                   product, requirements, architecture, security, change records, decisions
```

New to the code? Read the [code structure guide](docs/03-architecture/code-structure.md).

## Current status

Phase 4 (development foundation) complete. Phase 5 (platform foundation) done for the MVP: tenancy, identity, RBAC and audit tables exist; sign-in, sessions, organisation choice, super-administrator set-up, tenant management, the app layout, inviting people, assigning roles, suspending and removing members, viewing and ending sessions, in-app notifications, password reset, the organisation profile, departments and locations, and the audit log viewer work; every page and action is covered by role and tenant-isolation tests, audit events are append-only, and PostgreSQL Row-Level Security keeps tenants apart in the database. Phase 6 (employee and identity management) in progress: employee records with reporting lines, status and exit (CR-0015), and the application catalogue with owners (CR-0016). Each customer can be given its own set of features and options (CR-0017). Employees request access to applications, managers and owners approve, and IT records access given and removed (CR-0018). Managers and owners regularly confirm who still needs access (CR-0019). Employees and the access they already have can be imported from CSV files (CR-0020). Checklists guide managers and IT when somebody joins, changes job or leaves (CR-0021). Phase 6 is done for the MVP. Phase 7 (IT assets) in progress: a register of equipment with who has it, status and warranty (CR-0022), import of existing equipment (CR-0023), and software licences (CR-0024). Nexora has its own design with a grouped menu and a home page that shows what needs attention (CR-0025). Next: asset and licence reports. Progress per phase: [master plan tracker](docs/01-product/development-master-plan.md#0-progress-tracker). See [CHANGELOG.md](CHANGELOG.md) and [docs/changes/](docs/changes/).

Local demo login: see [docs/09-devops-deployment/local-development.md](docs/09-devops-deployment/local-development.md#demo-data-and-sign-in).
