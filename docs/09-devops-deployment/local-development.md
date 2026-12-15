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
npm run db:seed
npm run dev
```

Open <http://localhost:3000>. Health check: <http://localhost:3000/api/health>.

## Local services

| Service       | Host address     | Credentials (dev only)                              |
| ------------- | ---------------- | --------------------------------------------------- |
| PostgreSQL 17 | `localhost:5434` | `nexora` / `nexora_dev_password`, database `nexora` |

Postgres uses host port **5434** so it does not clash with other projects' Postgres on 5432. Change `POSTGRES_PORT` and `DATABASE_URL` in `.env` together if needed.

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

## Demo data

`npm run db:seed` creates tenant **ABC Technologies** (`abc-technologies`) with five departments, a Head Office location, seven system roles and an invited admin user `admin@abc-technologies.test` (no password yet — sign-in arrives with the authentication feature).
