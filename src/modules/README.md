# Modules

Business rules live here, grouped by area: `platform/` (the foundation), `employees/`, `applications/`, `access-requests/`, `access-reviews/` and `checklists/` (Phase 6), and `assets/` (Phase 7); others come in later phases. Each module has a `service.ts` with its operations; screens in `src/app` call them after checking access.

Conventions (tenant context, audit events, typed results, `server-only`): [code structure](../../docs/03-architecture/code-structure.md#srcmodules-business-rules).
