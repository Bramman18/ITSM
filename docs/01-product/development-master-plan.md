# NEXORA
# END-TO-END APPLICATION DEVELOPMENT MASTER PLAN

**Document Version:** 1.0  
**Product:** Nexora  
**Product Type:** Enterprise IT and Cybersecurity Management SaaS Platform  
**Development Approach:** Agile, modular and iterative  
**Initial Development Environment:** Windows 11 + Docker + WSL Ubuntu  
**Primary Programming Language:** TypeScript  
**Intended Cloud Platform:** AWS  
**Initial Development Budget:** Minimal – local development first

---

# 0. PROGRESS TRACKER

Kept up to date with every change record (`docs/changes/`). Status: **Done**, **In progress**, **Partly done** (some parts built, the rest planned), **Not started**.

Last updated: 2026-12-26 (CR-0024).

## Phases

| Phase | Name                                         | Status      | Notes                                                                                                   |
| ----- | -------------------------------------------- | ----------- | ------------------------------------------------------------------------------------------------------- |
| 1     | Product discovery and planning               | Done        | Product description, personas, non-functional requirements, user stories (CR-0001, CR-0002)             |
| 2     | System architecture and technical design     | Partly done | Architecture overview, ADR-0001 to 0004, schema overview done; API standards and threat model to follow |
| 3     | UI/UX design                                 | Not started | Screens are designed as each feature is built; a design system and wireframes are still to do          |
| 4     | Development environment and foundation       | Done        | Next.js, TypeScript, PostgreSQL, Prisma, Docker, GitHub, CI (CR-0001, CR-0002); code guide (CR-0013)    |
| 5     | Platform foundation                          | Done        | MVP scope complete and exit criterion met (CR-0003 to CR-0014); custom roles and two-step login deferred |
| 6     | Employee and identity management             | Done for MVP | See the Phase 6 table below; reminders and email wait for background jobs |
| 7 | IT asset management | In progress | Equipment and software licences done (CR-0022 to CR-0024); reports remain; see the Phase 7 table below |
| 8–16 | CMDB and IT service management through launch | Not started | |

## Phase 5 – Platform foundation

| #   | Item                        | Status      | Change records       | Remaining                                                            |
| --- | --------------------------- | ----------- | -------------------- | -------------------------------------------------------------------- |
| 1   | Tenant management           | Done        | CR-0004              |                                                                      |
| 2   | Organisation management     | Done        | CR-0007, CR-0015, CR-0022 | |
| 3   | User management             | Done        | CR-0005, CR-0011     | Editing a person's name and email comes with employee records       |
| 4   | Authentication              | Done        | CR-0003, CR-0006     | Two-step login deferred by product owner (US-109)                    |
| 5   | Session management          | Done        | CR-0003, CR-0012     | New-device sign-in notices could use the notification framework      |
| 6   | Role management             | Partly done | CR-0005              | Custom roles (US-112, later release)                                 |
| 7   | Permission management       | Done        | CR-0005, CR-0009     | Custom permissions per role come with custom roles (US-112)          |
| 8   | Tenant-level access control | Done        | CR-0009, CR-0010     | New tenant tables must get Row-Level Security (a test enforces it)   |
| 9   | Audit logging               | Done        | CR-0003 to CR-0009   | Append-only in the database since CR-0009; export later              |
| 10  | Notification framework      | Done        | CR-0003, CR-0014     | Live bell updates (without reload) and email digests later           |
| 11  | Basic administration        | Done        | CR-0004 to CR-0012   | A tenant settings page when modules need configurable defaults       |
| 12 | Features and options per tenant | Done | CR-0017 | Brought forward from Phase 16; plans, prices and payment stay there |

Phase 5 exit criterion: "Tenant isolation and role-based access tests pass."

## Phase 6 – Employee and identity management

| #   | Item                              | Status      | Change records   | Remaining                                                                       |
| --- | --------------------------------- | ----------- | ---------------- | ------------------------------------------------------------------------------- |
| 1 | Employee management | Done | CR-0015, CR-0018, CR-0020, CR-0021 | Reminders for checklist tasks once background jobs exist |
| 2   | Department management             | Done        | CR-0007, CR-0015 | Employees are assigned to departments; removal is blocked while assigned        |
| 3   | Employee-manager relationships    | Done        | CR-0015          | Org chart view later                                                            |
| 4 | Application catalogue | Done | CR-0016 | |
| 5 | Application ownership | Done | CR-0016, CR-0018 |  |
| 6 | Application access policies | Done | CR-0018 |  |
| 7 | Access request submission | Done | CR-0018 | Requesting for somebody else later |
| 8 | Approval workflows | Done | CR-0018 | Reminders and email later |
| 9 | Access rejection | Done | CR-0018 |  |
| 10 | Provisioning task tracking | Done | CR-0018 | Automatic set-up comes with integrations |
| 11 | Access revocation tracking | Done | CR-0018 |  |
| 12 | Access history | Done | CR-0018, CR-0020 |  |
| 13 | Periodic access reviews | Done | CR-0019 | Automatic start and reminders once background jobs exist |

Phase 6 deliverable: "Employees can request application access and authorised managers or application owners can approve requests."

## Phase 7 – IT asset management

| # | Item | Status | Change records | Remaining |
| --- | --- | --- | --- | --- |
| 1 | Asset categories | Done | CR-0022 | Own categories if customers ask |
| 2 | Asset registration | Done | CR-0022, CR-0023 | |
| 3 | Hardware inventory | Done | CR-0022 | Automatic discovery comes with integrations |
| 4 | Software inventory | Partly done | CR-0016, CR-0024 | Applications and licences are recorded; finding installed software comes with integrations |
| 5 | Asset ownership | Done | CR-0022 |  |
| 6 | Employee asset assignment | Done | CR-0022 |  |
| 7 | Department mapping | Done | CR-0022 |  |
| 8 | Asset lifecycle | Done | CR-0022 |  |
| 9 | Asset transfers | Done | CR-0022 |  |
| 10 | Asset returns | Done | CR-0022 |  |
| 11 | Warranty information | Done | CR-0022 | Reminders once background jobs exist |
| 12 | Software licence records | Done | CR-0024 | Reminders once background jobs exist |
| 13 | Asset reporting | Not started |  |  |

Phase 7 deliverable: "IT administrators can manage organisational hardware and software records and track their ownership and lifecycle."

---

# 1. PROJECT OBJECTIVE

Build Nexora as a secure, scalable, multi-tenant enterprise SaaS platform that integrates organisation management, identity and access governance, IT asset management, IT service management, CMDB, cybersecurity intelligence, automation and reporting.

The application must be designed for long-term commercial use.

The objective is not just to create a working web application. It is to build a maintainable software product that can be deployed, upgraded, secured, supported and sold to multiple organisations.

# 2. TECHNOLOGY STACK

## 2.1 Programming Languages

| Language | Purpose |
|---|---|
| TypeScript | Main frontend and backend programming language |
| HTML | Web page structure |
| CSS | Styling and layouts |
| SQL | Database queries |
| Bash | Linux commands and automation |
| YAML | Docker and CI/CD configurations |
| JSON | API communication and configuration |

TypeScript will be the primary programming language.

## 2.2 Frontend Technologies

- Next.js
- React
- TypeScript
- Tailwind CSS
- Reusable UI components
- Responsive design

## 2.3 Backend Technologies

- Node.js
- TypeScript
- Next.js server-side functionality initially
- REST APIs
- Backend business logic
- Authentication and authorisation
- Background processing

## 2.4 Database Technologies

- PostgreSQL
- Prisma ORM
- SQL
- Database migrations
- Database indexing
- Relational data modelling

## 2.5 Supporting Technologies

- Redis – caching and background processing support.
- Job queue – asynchronous tasks.
- Docker – application containerisation.
- Docker Compose – local multi-container development.
- Git – version control.
- GitHub – source code management.
- GitHub Actions – CI/CD.
- AWS – eventual production hosting.

## 2.6 Development and Testing Tools

- Visual Studio Code.
- Windows Terminal.
- WSL Ubuntu.
- Postman.
- Vitest.
- Playwright.
- ESLint.
- Prettier.
- OWASP ZAP.
- k6.

The exact tools and versions will be recorded in the project configuration and documentation.

---

# 3. DOCUMENTATION MANAGEMENT

All primary technical documentation must be maintained inside the GitHub project repository.

Root documentation:

- README.md
- CONTRIBUTING.md
- CHANGELOG.md
- docs/

Documentation directory:

docs/
  01-product/
  02-requirements/
  03-architecture/
  04-database/
  05-api/
  06-ui-ux/
  07-security/
  08-testing/
  09-devops-deployment/
  10-user-guides/
  decisions/

## Documents to create

### Product documentation
- Product vision.
- Product objectives.
- Target customer profiles.
- Product roadmap.
- Module catalogue.
- Product requirements document.

### Requirements documentation
- Functional requirements.
- Non-functional requirements.
- User stories.
- Use cases.
- Acceptance criteria.
- Business rules.

### Architecture documentation
- High-level architecture.
- Application architecture.
- Frontend architecture.
- Backend architecture.
- Integration architecture.
- Infrastructure architecture.
- Architecture decision records.

### Database documentation
- Entity relationship diagram.
- Database schema.
- Table definitions.
- Relationship definitions.
- Indexing strategy.
- Migration procedures.
- Data retention requirements.

### API documentation
- API standards.
- Endpoint catalogue.
- Authentication requirements.
- Request and response formats.
- Error response formats.
- API versioning.

### Security documentation
- Authentication design.
- Authorisation design.
- RBAC matrix.
- Tenant isolation.
- Security requirements.
- Secrets management.
- Audit logging.
- Backup and recovery.
- Incident response.

### Testing documentation
- Test strategy.
- Test cases.
- Unit test requirements.
- Integration test requirements.
- End-to-end test scenarios.
- Security test cases.
- Performance test plans.

### Deployment documentation
- Local development setup.
- Docker configuration.
- Environment configuration.
- CI/CD procedures.
- AWS infrastructure.
- Domain and HTTPS configuration.
- Production deployment.
- Rollback procedures.
- Monitoring and backup procedures.

---

# 4. COMPLETE DEVELOPMENT LIFECYCLE

We will follow the stages below in order.

## PHASE 1 – PRODUCT DISCOVERY AND PLANNING

Objective: Establish what Nexora will do and why.

Activities:

1. Finalise the product vision.
2. Identify target customer segments.
3. Identify business problems.
4. Define user personas.
5. Define product modules.
6. Document user journeys.
7. Identify business workflows.
8. Define functional requirements.
9. Define non-functional requirements.
10. Prioritise MVP features.
11. Prepare the product roadmap.

Deliverables:

- Product Requirements Document.
- Module catalogue.
- User stories.
- User journey diagrams.
- MVP scope.
- Product roadmap.

Exit criteria:

The initial release scope, user types, workflows and acceptance criteria are documented and reviewed.

## PHASE 2 – SYSTEM ARCHITECTURE AND TECHNICAL DESIGN

Objective: Define how Nexora will be built.

Activities:

1. Select application architecture.
2. Define frontend architecture.
3. Define backend architecture.
4. Define database architecture.
5. Define API standards.
6. Design authentication.
7. Design authorisation.
8. Design multi-tenancy.
9. Define integration architecture.
10. Define hosting architecture.
11. Define security boundaries.

Architecture decision:

Use a modular monolith initially.

Each business module must have clear responsibilities and boundaries.

Deliverables:

- System architecture diagram.
- Application architecture.
- Module dependency diagram.
- API design standards.
- Database design plan.
- Security architecture.
- Architecture decision records.

Exit criteria:

The technical design is sufficiently clear to begin implementing the foundation without major architectural guesswork.

## PHASE 3 – UI/UX DESIGN

Objective: Design the application before implementing complex screens.

Activities:

1. Define application navigation.
2. Create design system.
3. Design login screens.
4. Design dashboards.
5. Design user management.
6. Design organisation management.
7. Design application catalogue.
8. Design access request workflows.
9. Design asset inventory.
10. Design reporting interfaces.
11. Review responsive layouts.

Tools:

- Figma.
- Draw.io.
- Mermaid.

Deliverables:

- Wireframes.
- UI mockups.
- Design system.
- Navigation design.
- User workflow diagrams.

Exit criteria:

The initial MVP screens and their user interactions are defined.

## PHASE 4 – DEVELOPMENT ENVIRONMENT AND PROJECT FOUNDATION

Objective: Prepare the development environment and establish project standards.

Activities:

1. Review the existing Nexora project.
2. Confirm Node.js and npm versions.
3. Configure TypeScript.
4. Configure Next.js.
5. Configure Tailwind CSS.
6. Configure PostgreSQL.
7. Configure Prisma.
8. Configure Docker.
9. Configure Docker Compose.
10. Establish Git repository.
11. Configure GitHub.
12. Establish environment configuration.
13. Establish project folder structure.
14. Configure linting and formatting.
15. Configure initial automated tests.

Deliverables:

- Working local application.
- Database connection.
- Docker-based development environment.
- GitHub repository.
- Initial CI checks.
- Development documentation.

Exit criteria:

A developer can clone the project, configure the environment and run the application using documented instructions.

## PHASE 5 – PLATFORM FOUNDATION

Objective: Build the common platform capabilities used by every module.

Development order:

1. Tenant management.
2. Organisation management.
3. User management.
4. Authentication.
5. Session management.
6. Role management.
7. Permission management.
8. Tenant-level access control.
9. Audit logging.
10. Notification framework.
11. Basic administration.

Critical requirements:

- Tenant isolation.
- Server-side authorisation.
- Secure password and session management.
- MFA design.
- Audit history.
- Secure environment configuration.

Deliverables:

A working multi-tenant platform where users can sign in and access only authorised organisational information.

Exit criteria:

Tenant isolation and role-based access tests pass.

## PHASE 6 – EMPLOYEE AND IDENTITY MANAGEMENT

Objective: Implement identity lifecycle and enterprise application access governance.

Development order:

1. Employee management.
2. Department management.
3. Employee-manager relationships.
4. Application catalogue.
5. Application ownership.
6. Application access policies.
7. Access request submission.
8. Approval workflows.
9. Access rejection.
10. Provisioning task tracking.
11. Access revocation tracking.
12. Access history.
13. Periodic access reviews.

Deliverables:

Employees can request application access and authorised managers or application owners can approve requests.

Provisioning status must be tracked separately from approval status.

## PHASE 7 – IT ASSET MANAGEMENT

Objective: Build hardware and software asset visibility.

Development order:

1. Asset categories.
2. Asset registration.
3. Hardware inventory.
4. Software inventory.
5. Asset ownership.
6. Employee asset assignment.
7. Department mapping.
8. Asset lifecycle.
9. Asset transfers.
10. Asset returns.
11. Warranty information.
12. Software licence records.
13. Asset reporting.

Deliverables:

IT administrators can manage organisational hardware and software records and track their ownership and lifecycle.

## PHASE 8 – CMDB AND IT SERVICE MANAGEMENT

Objective: Build infrastructure relationships and IT operational workflows.

Development order:

1. Configuration item management.
2. CI classification.
3. CI relationships.
4. Application dependency mapping.
5. Incident management.
6. Service request management.
7. Service catalogue.
8. Problem management.
9. Change management.
10. SLA management.
11. Knowledge management.

Deliverables:

A working IT operations platform with asset relationships, incidents, service requests and basic change management.

## PHASE 9 – CYBERSECURITY INTELLIGENCE

Objective: Connect security information with organisational assets.

Development order:

1. Integration framework.
2. Qualys API integration.
3. Asset data ingestion.
4. Vulnerability ingestion.
5. Asset correlation.
6. Vulnerability severity mapping.
7. Risk prioritisation.
8. Remediation tracking.
9. Security dashboards.
10. Compliance visibility.

Deliverables:

Nexora can import authorised security information and present it alongside organisational assets and remediation workflows.

## PHASE 10 – CLOUD AND EXTERNAL INTEGRATIONS

Objective: Expand visibility and automate operations through external systems.

Potential integrations:

- Microsoft Entra ID.
- Active Directory.
- Microsoft Intune.
- ManageEngine ServiceDesk Plus.
- Qualys.
- Microsoft Teams.
- AWS.
- Microsoft Azure.

Activities:

1. API authentication.
2. Integration configuration.
3. Credential storage.
4. Data mapping.
5. Synchronisation.
6. Scheduled jobs.
7. Retry mechanisms.
8. Integration monitoring.
9. Error reporting.
10. Audit logging.

Deliverables:

Nexora can exchange data with selected enterprise systems through secure integrations.

## PHASE 11 – AUTOMATION AND ADVANCED CAPABILITIES

Objective: Reduce manual IT operations.

Activities:

1. Workflow engine.
2. Workflow triggers.
3. Approval conditions.
4. Automated notifications.
5. Scheduled workflows.
6. Task assignment.
7. SLA escalation.
8. Integration-based automation.
9. AI-assisted reporting.
10. Natural-language search.

Deliverables:

Configurable workflows that automate selected business processes with appropriate permissions and audit records.

## PHASE 12 – QUALITY ASSURANCE

Objective: Validate functionality, security and reliability.

Testing categories:

- Unit testing.
- Integration testing.
- API testing.
- UI testing.
- End-to-end testing.
- Security testing.
- Performance testing.
- Regression testing.
- Database migration testing.
- Tenant isolation testing.

Tools:

- Vitest.
- Playwright.
- Postman.
- OWASP ZAP.
- k6.

Deliverables:

- Test plans.
- Automated test suites.
- Test reports.
- Defect tracking.
- Security assessment results.

Exit criteria:

All release-blocking defects are resolved, required tests pass and production readiness criteria are met.

## PHASE 13 – CI/CD AND RELEASE MANAGEMENT

Objective: Automate application builds, tests and deployments.

Tools:

- Git.
- GitHub.
- GitHub Actions.
- Docker.
- Container registry.

Pipeline:

1. Developer creates a feature branch.
2. Developer writes code.
3. Developer commits changes.
4. Changes are pushed to GitHub.
5. Pull request is created.
6. Automated checks execute.
7. Code review is completed.
8. Changes are merged.
9. Application image is built.
10. Image is published to a container registry.
11. Staging deployment is triggered.
12. Staging tests are executed.
13. Production approval is obtained.
14. Production deployment is executed.
15. Post-deployment checks are completed.

Deliverables:

Automated CI/CD pipeline with controlled release management.

## PHASE 14 – AWS HOSTING AND PRODUCTION DEPLOYMENT

Objective: Make Nexora available to real users through the internet.

Proposed AWS services:

| Service | Purpose |
|---|---|
| Route 53 | DNS management |
| Application Load Balancer | Traffic routing |
| ECS with Fargate | Container hosting |
| Amazon ECR | Container image storage |
| Amazon RDS PostgreSQL | Managed database |
| ElastiCache for Redis | Managed Redis |
| S3 | File and object storage |
| Secrets Manager | Secure credentials |
| CloudWatch | Monitoring and logs |
| AWS Backup | Backup management |
| Certificate Manager | TLS certificates |

These services are a proposed production architecture. The final service selection must be based on workload, security, cost and availability requirements.

Deployment activities:

1. Create AWS account and establish billing alerts.
2. Configure IAM and administrative security.
3. Select the AWS region.
4. Design the network and security groups.
5. Configure container registry.
6. Provision application hosting.
7. Provision PostgreSQL.
8. Configure Redis if required.
9. Configure object storage.
10. Configure secrets.
11. Configure domain and DNS.
12. Enable HTTPS.
13. Deploy the application.
14. Execute database migrations.
15. Verify connectivity.
16. Verify security configuration.
17. Verify backups.
18. Execute production smoke tests.

Deliverables:

A live Nexora application accessible through its configured domain.

## PHASE 15 – PRODUCTION OPERATIONS

Objective: Maintain the live application.

Activities:

- Application monitoring.
- Infrastructure monitoring.
- Centralised logging.
- Error tracking.
- Uptime monitoring.
- Database monitoring.
- Backup verification.
- Recovery testing.
- Security updates.
- Dependency updates.
- Performance optimisation.
- Capacity planning.
- Incident management.
- Release management.
- Customer support.

Deliverables:

A monitored and maintainable production service with documented operating procedures.

## PHASE 16 – COMMERCIAL LAUNCH

Objective: Prepare Nexora for paying customers.

Activities:

1. Customer onboarding.
2. Tenant creation.
3. Subscription management.
4. Feature entitlements (switches per tenant done early in CR-0017; plans remain).
5. Customer administration.
6. Documentation.
7. Customer support process.
8. Pricing validation.
9. Service terms and privacy documentation.
10. Production support readiness.

Deliverables:

A commercially deployable SaaS product with customer onboarding and support processes.

---

# 5. SOFTWARE DEVELOPMENT STANDARDS

The following standards apply throughout development.

## Code standards
- TypeScript strict mode.
- Consistent naming conventions.
- ESLint.
- Prettier.
- Reusable components.
- Modular business logic.
- No unnecessary code duplication.
- Code review for important changes.

## Git standards
- Main branch protected.
- Feature branches.
- Pull requests.
- Meaningful commit messages.
- No secrets in source control.
- Version tags for releases.

## Database standards
- Prisma migrations.
- Foreign keys.
- Unique constraints.
- Appropriate indexes.
- Tenant-aware data access.
- Backup and restore procedures.
- Controlled schema changes.

## Security standards
- OWASP guidance.
- Least-privilege access.
- Server-side authorisation.
- Secure secret management.
- HTTPS.
- Encryption.
- Audit logging.
- Input validation.
- Dependency vulnerability scanning.
- Secure error handling.

## API standards
- Consistent endpoint naming.
- Request validation.
- Consistent response formats.
- Appropriate status codes.
- Pagination.
- Filtering.
- Rate limiting.
- API documentation.
- Versioning strategy.

## Deployment standards
- Separate development, staging and production.
- No production secrets in source code.
- Automated tests before release.
- Database migration planning.
- Rollback procedures.
- Production monitoring.
- Backup and recovery testing.

---

# 6. MVP DEVELOPMENT PRIORITY

The first commercial release will focus on:

1. Multi-tenant foundation.
2. Organisation management.
3. User management.
4. Authentication.
5. RBAC.
6. Employee management.
7. Application catalogue.
8. Application access requests.
9. Approval workflows.
10. Provisioning tracking.
11. Hardware asset inventory.
12. Software inventory.
13. Asset assignment.
14. Audit logs.
15. Basic dashboards.

Advanced ITSM, CMDB, cybersecurity integrations, cloud management and AI will follow in subsequent releases.

---

# 7. DEVELOPMENT GOVERNANCE

Every feature must follow this lifecycle:

1. Requirement documented.
2. User story created.
3. Acceptance criteria defined.
4. UI/UX designed where necessary.
5. Architecture reviewed.
6. Database changes designed.
7. Implementation completed.
8. Unit tests written.
9. Integration tests completed.
10. Security implications reviewed.
11. Pull request reviewed.
12. Changes merged.
13. Staging deployment.
14. Acceptance testing.
15. Production release.
16. Documentation updated.

A feature is not considered complete merely because the screen works.

It must also satisfy its business requirements, security controls, tests and documentation requirements.

---

# 8. PROJECT SUCCESS DEFINITION

Nexora will be considered ready for its first commercial release when:

- Organisations can be onboarded securely.
- Users can authenticate.
- Tenant isolation is verified.
- Permissions are enforced.
- Employees can request application access.
- Managers can approve or reject requests.
- Provisioning activities can be tracked.
- IT assets can be registered and assigned.
- Software inventory can be maintained.
- Important actions are audited.
- Required automated tests pass.
- Production deployment is repeatable.
- Monitoring and backups are operational.
- Customer onboarding and support procedures are documented.

---

# 9. LONG-TERM PRODUCT DIRECTION

Nexora will evolve into a unified IT and cybersecurity management ecosystem.

Future capabilities may include:

- Advanced IAM and identity governance.
- ITAM and software licence optimisation.
- CMDB and service mapping.
- Enterprise ITSM.
- Vulnerability and risk management.
- Cloud and network visibility.
- Compliance and governance.
- Workflow automation.
- AI-assisted operations.
- MSP multi-customer management.
- Advanced analytics.

The platform will grow through modular releases based on customer needs, commercial validation and technical readiness.

**Final development principle:**

Build the right foundation first, implement one complete business workflow at a time, test every feature, document every important decision, automate deployments and operate the live application as a professional SaaS product.