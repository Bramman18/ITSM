# CR-0002: Remove unused services; change documentation process; GitHub

| Field        | Value                            |
| ------------ | -------------------------------- |
| Date         | 2026-12-15                       |
| Type         | Configuration / Documentation    |
| Phase        | Phase 4 – Development foundation |
| User stories | US-005, US-006                   |
| Status       | Done                             |

## 1. Summary

Removed Redis and unused starter files because no current feature needs them. Introduced a mandatory documentation process: every change gets a change record linked to user stories and a changelog entry, and is pushed to the GitHub repository. Wrote the requirements baseline: personas, non-functional requirements and user stories for Phase 4 and Phase 5.

## 2. Reason

Product owner request: keep the local environment to what is needed now, document every change with user stories, and store every change in `https://github.com/Bramman18/ITSM`.

## 3. Scope

- **In scope:** Redis removal, unused file removal, change-record process and template, requirements documents, project rules for contributors and AI assistants, first push to GitHub.
- **Out of scope:** Containers and software belonging to other projects on the machine (Docker Desktop Kubernetes, the `pulseops-ai` database) — not touched.

## 4. Changes made

| Area                           | Change                                                                                                                                                                                                                                                                                             |
| ------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Database                       | None                                                                                                                                                                                                                                                                                               |
| Backend / API                  | Removed unused `REDIS_URL` setting.                                                                                                                                                                                                                                                                |
| UI                             | None                                                                                                                                                                                                                                                                                               |
| Configuration / infrastructure | Removed the Redis service, its data volume and image; removed unused default images in `public/`; removed the optional Prisma AI-assistant guides that `prisma init` added (`.agents`, `.windsurf`, `.claude/skills`, `skills-lock.json`) — not part of the application. Git remote set to GitHub. |
| Documentation                  | `docs/changes/` (process, template, CR-0001, CR-0002); `docs/02-requirements/` (personas, non-functional requirements, EPIC-00 and EPIC-01 user stories); `CLAUDE.md` project rules; CONTRIBUTING and CHANGELOG updated.                                                                           |

## 5. Acceptance criteria and verification

| Story  | Criterion                                 | How verified                              | Result |
| ------ | ----------------------------------------- | ----------------------------------------- | ------ |
| US-005 | Only PostgreSQL runs                      | `docker compose ps` shows only `postgres` | Pass   |
| US-005 | Unused files removed                      | Repository review                         | Pass   |
| US-006 | Change record links stories               | This document and CR-0001                 | Pass   |
| US-006 | Pushed to GitHub with CR number in commit | `git push` to `main`                      | Pass   |

## 6. Security review

No security impact: removes an unused service (smaller attack surface) and adds documentation. No secrets committed (`.env` excluded, verified before push).

## 7. Database migration

None.

## 8. Rollback

Revert the commit. To restore Redis, re-add the service block to `docker-compose.yml` (in git history at CR-0001).

## 9. Follow-ups

- Decide whether to require pull requests and protect `main` on GitHub (master plan §5 Git standards).
- Redis returns when the first background job or integration sync is built.
