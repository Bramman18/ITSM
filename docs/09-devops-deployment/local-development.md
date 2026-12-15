# Local development setup

## Prerequisites

| Tool                           | Version used                                                                |
| ------------------------------ | --------------------------------------------------------------------------- |
| Node.js                        | 24.x                                                                        |
| npm                            | 11.x                                                                        |
| Docker Desktop (WSL 2 backend) | 29.x, Compose v5                                                            |
| Git                            | 2.5x                                                                        |
| VS Code                        | recommended extensions: ESLint, Prettier, Prisma, Tailwind CSS IntelliSense |

## First-time setup

```powershell
git clone <repo-url> nexora
cd nexora
Copy-Item .env.example .env
docker compose up -d
npm install
npm run db:migrate
npm run db:app-user
npm run db:seed
npm run dev
```

Open <http://localhost:3000>. Health check: <http://localhost:3000/api/health>.

## Local services

| Service       | Host address     | Credentials (dev only)                              |
| ------------- | ---------------- | --------------------------------------------------- |
| PostgreSQL 17 | `localhost:5434` | `nexora` / `nexora_dev_password`, database `nexora` |

Postgres uses host port **5434** so it does not clash with other projects' Postgres on 5432. Change `POSTGRES_PORT`, `DATABASE_URL` and `DATABASE_ADMIN_URL` in `.env` together if needed.

**Two database logins (CR-0010).** `DATABASE_ADMIN_URL` (`nexora`) owns the schema and runs migrations. The app, the tests and the seed use `DATABASE_URL` (`nexora_web`), which PostgreSQL Row-Level Security applies to. `npm run db:app-user` creates or updates that login from the name and password in `DATABASE_URL`; run it after the first migration and whenever you change that password. Existing checkouts from before CR-0010: add `DATABASE_ADMIN_URL` (your old `DATABASE_URL`), point `DATABASE_URL` at `nexora_web` as in `.env.example`, then run `npm run db:migrate` and `npm run db:app-user`. See [tenant isolation](../07-security/tenant-isolation.md).

## Everyday commands

```powershell
docker compose up -d        # start services
docker compose ps           # check they are healthy
docker compose logs -f postgres
docker compose down         # stop (keeps data)
npm run db:studio           # browse data
npm run db:reset            # wipe local DB, re-run migrations and seed
```

## npm install-script approvals

npm 11 blocks dependency install scripts until approved. This project needs `esbuild`, `prisma` and `@prisma/engines`; approvals are recorded in `package.json` under `allowScripts`. If `npm install` warns about a new package, review it before running `npm install-scripts approve <pkg>`.

## Demo data and sign-in

`npm run db:seed` creates tenant **ABC Technologies** (`abc-technologies`) with five departments, a Head Office location, seven system roles and a demo Organisation Administrator:

| Email                         | Password                   | Use                                                            |
| ----------------------------- | -------------------------- | -------------------------------------------------------------- |
| `admin@abc-technologies.test` | `abc-demo-local-only-2026` | Local development only. The seed refuses to run in production. |

Sign in at <http://localhost:3000/sign-in>.

## Platform super administrator

Create (or re-send the link for) a platform super administrator. The command never asks for a password; it issues a single-use link (valid 7 days) where the person chooses their own:

```powershell
npm run platform:bootstrap -- --email you@example.com --name "Your Name"
```

The link is emailed when email is configured, and always printed in the terminal.

## Email (Gmail)

Without email settings, emails are printed in the dev-server or command output. To send real email through Gmail:

1. Turn on 2-Step Verification on the Google account that will send the email.
2. Create an **App Password**: Google Account → Security → App passwords. Copy the 16-character password.
3. In `.env` set `SMTP_USER` to the Gmail address and `SMTP_PASSWORD` to the App Password. Optionally set `EMAIL_FROM`, e.g. `Nexora <you@gmail.com>`.
4. Restart `npm run dev`.

Never use the normal Gmail password, and never commit `.env`.

## Tests

`npm test` runs unit tests and integration tests. Integration tests use the local database (Docker must be running) and remove the test data they create.

Audit events are append-only in the database. To remove audit rows by hand (for example after a manual test), do it in one transaction that first enables maintenance:

```sql
BEGIN;
SELECT set_config('nexora.audit_maintenance', 'on', true);
DELETE FROM "AuditEvent" WHERE ...;
COMMIT;
```

Tests use `purgeAuditEvents()` from `tests/integration/helpers.ts`, which does the same.
