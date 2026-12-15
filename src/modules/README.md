# Modules

Business rules live here, grouped by area (`platform/` today; `employees/`, `assets/` and others in later phases). Each module has a `service.ts` with its operations; screens in `src/app` call them after checking access.

Conventions (tenant context, audit events, typed results, `server-only`): [code structure](../../docs/03-architecture/code-structure.md#srcmodules-business-rules).
