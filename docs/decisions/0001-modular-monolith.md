# ADR-0001: Start as a modular monolith

- **Status:** Accepted
- **Date:** 2026-12-15

## Context

Nexora will eventually span 17 modules (IAM, ITAM, ITSM, CMDB, security, integrations…). The team is small and budget is minimal. Microservices would add deployment, networking, observability and data-consistency costs long before they pay off.

## Decision

Build one Next.js application (UI + API route handlers) deployed as one container, organised internally into business modules under `src/modules/<module>/`.

Rules:

- A module owns its business logic, validation and data access for its tables.
- Route handlers and React server components are thin: they authenticate, authorise, validate input and call module functions.
- Modules call each other through exported functions in the module's `index.ts`, never by reaching into another module's internals.
- Background work (integration syncs, notifications) runs in a separate worker process from the same codebase, using Redis as the queue.

## Consequences

- One deploy, one database, simple local development.
- Module boundaries keep the option to extract a service later (e.g. the integration worker) if load or team size demands it.
- Requires discipline in code review to keep boundaries clean.
