# Personas

Summary of the user types in the [product description §5](../01-product/product-description.md). The role key is the system role that usually serves the persona (see [RBAC matrix](../07-security/rbac-matrix.md)).

| Persona                          | Role key                  | Main goals                                                                       | MVP    |
| -------------------------------- | ------------------------- | -------------------------------------------------------------------------------- | ------ |
| Platform Super Administrator     | `isPlatformAdmin`         | Create and manage customer tenants; monitor the platform                         | Yes    |
| Organisation Administrator       | `org_admin`               | Set up the organisation, departments and locations; invite users; assign roles   | Yes    |
| IT Administrator                 | `it_admin`                | Maintain hardware and software inventory; assign assets                          | Yes    |
| IAM Administrator                | `iam_admin`               | Maintain the application catalogue; process access requests; record provisioning | Yes    |
| Security Administrator / Analyst | `security_analyst`        | Review assets, risk and audit history                                            | Partly |
| Manager / Department Head        | `manager`                 | Approve team access requests; see team assets                                    | Yes    |
| Auditor                          | `auditor`                 | Read-only review of configuration and audit log                                  | Yes    |
| Employee / End User              | `employee`                | Request application access; see own assets and requests                          | Yes    |
| MSP Administrator                | (multi-tenant membership) | Manage several customer tenants from one login                                   | Later  |
| Developer / Operator (internal)  | —                         | Build, test, deploy and operate Nexora                                           | Yes    |
