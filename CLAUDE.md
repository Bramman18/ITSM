@AGENTS.md

# Nexora project rules

These rules apply to every change, by people and AI assistants alike.

## Every change is documented

For every change (feature, fix, configuration, infrastructure, documentation process):

1. **User stories first.** Find the story in `docs/02-requirements/user-stories/EPIC-*.md`, or write a new one (next free `US-NNN`, persona / capability / benefit, numbered testable acceptance criteria). Update its status.
2. **Change record.** Copy `docs/changes/_template.md` to `docs/changes/CR-NNNN-short-name.md` (next free number), fill every section, add it to the index in `docs/changes/README.md`.
3. **Changelog.** Add a section for the CR in `CHANGELOG.md`.
4. **Related docs.** Update whatever the change affects: schema overview, RBAC matrix (a unit test checks it against the code), ADRs for significant decisions, local setup guide, README.

## Every change is stored on GitHub

- Remote: `https://github.com/Bramman18/ITSM.git` (`origin`).
- Before committing run: `npm run format:check`, `npm run lint`, `npm run typecheck`, `npm test` (and `npm run build` for code changes).
- Commit message starts with the CR number: `CR-0003 feat(auth): password sign-in`.
- Push after each completed change. Never commit `.env` or other secrets.

## Keep it lean

Add services, containers or dependencies only when a feature being built needs them, and record why in the change record.

## Local environment

- Postgres runs in Docker on host port **5434** (5432 is used by another project).
- Prisma is pinned to stable 7.10.1; bump `prisma` and `@prisma/client` together.
