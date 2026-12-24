# ADR-0005: Features and options are switched per tenant

- **Status:** Accepted
- **Date:** 2026-12-24

## Context

Customers will buy different parts of Nexora, and sometimes only some options within a part. The product owner decides this per customer. Payment and plans come at commercial launch (Phase 16), but the modules are being built now, and adding switches afterwards would mean revisiting every one of them.

## Decision

- Features, their options and what they require are defined in code (`src/modules/platform/features/catalogue.ts`). Which ones a tenant has is stored in `TenantFeature`: a row means on, no row means off.
- Each permission belongs to a feature, or to the core that is always on. When a feature is off, its permissions are left out while the person's access is worked out, so the existing access registry, pages, actions and menu all follow without checks of their own.
- Options are respected in the services, inside the same transaction as the work, and used by pages to hide fields.
- Switching off hides and never deletes. Rules that belong to an option do not apply while it is off.
- Only platform administration can write `TenantFeature`; Row-Level Security refuses writes from a tenant.

## Alternatives considered

- **Switches in each customer's roles:** a tenant administrator manages roles, so they could give themselves features they have not bought.
- **Plans only (Basic, Pro):** too coarse for "this customer wants only these parts". Plans can later be named sets of switches on top of this model.
- **A feature-flag service:** another dependency for something the database does well.

## Consequences

- Every new module must be added to the catalogue and its permissions mapped; the compiler refuses an unmapped permission.
- A feature added later is off for existing tenants until it is switched on. A migration can switch it on for everyone.
- After an option was off, stored data may need attention when it returns, such as an application whose owner has since left. Saving that record then asks for a current owner.
