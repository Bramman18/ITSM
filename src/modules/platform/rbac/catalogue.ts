/**
 * Nexora permission catalogue and default system roles.
 *
 * This file is the single source of truth for permission keys. The seed script
 * syncs it into the `Permission` table, and server code checks against these keys.
 * Format: `<resource>:<action>`.
 */

export const PERMISSIONS = {
  // Platform foundation
  "organisation:read": "View organisation profile, departments and locations",
  "organisation:manage": "Create and edit organisation, departments and locations",
  "user:read": "View users in the tenant",
  "user:manage": "Invite, activate, deactivate and edit users",
  "role:read": "View roles and permissions",
  "role:manage": "Create custom roles and assign roles to users",
  "audit:read": "View the audit log",

  // Employee & identity governance (Phase 6)
  "employee:read": "View employee records",
  "employee:manage": "Create and edit employee records",
  "application:read": "View the application catalogue",
  "application:manage": "Manage applications, owners and access policies",
  "access_request:create": "Submit application access requests",
  "access_request:approve": "Approve or reject access requests",
  "access_request:provision": "Record provisioning and revocation of access",

  // IT asset management (Phase 7)
  "asset:read": "View hardware and software assets",
  "asset:manage": "Register, assign, transfer and retire assets",

  // Reporting
  "dashboard:read": "View dashboards and reports",
} as const satisfies Record<string, string>;

export type PermissionKey = keyof typeof PERMISSIONS;

export const ALL_PERMISSIONS = Object.keys(PERMISSIONS) as PermissionKey[];

export interface SystemRoleDefinition {
  key: string;
  name: string;
  description: string;
  permissions: readonly PermissionKey[];
}

export const SYSTEM_ROLES: readonly SystemRoleDefinition[] = [
  {
    key: "org_admin",
    name: "Organisation Administrator",
    description: "Full administrative control of the tenant.",
    permissions: ALL_PERMISSIONS,
  },
  {
    key: "it_admin",
    name: "IT Administrator",
    description: "Manages IT assets and software inventory.",
    permissions: [
      "organisation:read",
      "user:read",
      "employee:read",
      "application:read",
      "asset:read",
      "asset:manage",
      "access_request:create",
      "dashboard:read",
    ],
  },
  {
    key: "iam_admin",
    name: "IAM Administrator",
    description: "Manages applications, access policies and provisioning.",
    permissions: [
      "organisation:read",
      "user:read",
      "employee:read",
      "application:read",
      "application:manage",
      "access_request:create",
      "access_request:approve",
      "access_request:provision",
      "dashboard:read",
    ],
  },
  {
    key: "security_analyst",
    name: "Security Analyst",
    description: "Reviews assets and security posture.",
    permissions: [
      "organisation:read",
      "employee:read",
      "asset:read",
      "audit:read",
      "dashboard:read",
    ],
  },
  {
    key: "manager",
    name: "Manager",
    description: "Approves team requests and reviews team assets.",
    permissions: [
      "organisation:read",
      "employee:read",
      "application:read",
      "asset:read",
      "access_request:create",
      "access_request:approve",
      "dashboard:read",
    ],
  },
  {
    key: "auditor",
    name: "Auditor",
    description: "Read-only access including the audit log.",
    permissions: ALL_PERMISSIONS.filter((p) => p.endsWith(":read")),
  },
  {
    key: "employee",
    name: "Employee",
    description: "Self-service: request access and view own assets.",
    permissions: ["application:read", "access_request:create"],
  },
];

export function permissionParts(key: PermissionKey): { module: string; action: string } {
  const [module, action] = key.split(":");
  return { module, action };
}
