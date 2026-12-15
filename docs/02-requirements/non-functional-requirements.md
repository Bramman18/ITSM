# Non-functional requirements

Initial targets for the first commercial release. Refine with customer input.

| ID      | Area                  | Requirement                                                                                                                                                            |
| ------- | --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| NFR-001 | Tenant isolation      | A user can never read or change another tenant's data. Verified by automated tests for every module.                                                                   |
| NFR-002 | Authorisation         | Every server action and API endpoint checks permissions on the server. The UI hiding a button is not a control.                                                        |
| NFR-003 | Authentication        | Passwords hashed with Argon2id; account lockout after repeated failures. MFA (TOTP) deferred by product owner decision (2026-12-15); the data model keeps room for it. |
| NFR-004 | Sessions              | Server-side sessions, `HttpOnly` + `Secure` + `SameSite` cookies, idle timeout, absolute timeout, and revocation.                                                      |
| NFR-005 | Audit                 | Sign-ins, permission changes, data changes to important records and all administrative actions write an append-only audit event.                                       |
| NFR-006 | Input validation      | All external input is validated on the server with schemas (Zod).                                                                                                      |
| NFR-007 | Secrets               | No secrets in source control. Production secrets in AWS Secrets Manager.                                                                                               |
| NFR-008 | Transport and storage | HTTPS only in staging and production; database encrypted at rest.                                                                                                      |
| NFR-009 | Performance           | Typical pages and API calls respond in under 500 ms at the 95th percentile with 10,000 assets per tenant.                                                              |
| NFR-010 | Availability          | 99.5% monthly target for the first release; health endpoint for load balancer checks.                                                                                  |
| NFR-011 | Backup                | Daily automated database backups, 14-day retention, restore tested quarterly.                                                                                          |
| NFR-012 | Maintainability       | TypeScript strict; lint, format, type and test checks pass in CI before merge.                                                                                         |
| NFR-013 | Traceability          | Every change has a change record linked to user stories (`docs/changes/`).                                                                                             |
| NFR-014 | Accessibility         | UI aims for WCAG 2.2 AA.                                                                                                                                               |
