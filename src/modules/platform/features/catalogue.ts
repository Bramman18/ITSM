import type { PermissionKey } from "@/modules/platform/rbac/catalogue";

/**
 * What Nexora offers, and what each customer can be given (US-122, US-123).
 *
 * A feature is a part of the product a tenant either has or does not have; options are
 * smaller switches inside it. Which ones a tenant has is stored in `TenantFeature`.
 * This file has no server code, so the switches form can use it too.
 *
 * Adding a feature: add it here, map its permissions in PERMISSION_FEATURE, and list
 * it only once it is built, because platform administrators can sell what they see.
 */

export type FeatureKey = "employees" | "applications" | "access_requests" | "assets";
export type OptionKey =
  | "employees.reporting_lines"
  | "employees.import"
  | "employees.checklists"
  | "employees.own_checklists"
  | "applications.owners"
  | "access_requests.manager_approval"
  | "access_requests.owner_approval"
  | "access_requests.reviews"
  | "access_requests.import"
  | "assets.assignments"
  | "assets.own_equipment"
  | "assets.purchases"
  | "assets.import"
  | "assets.licences"
  | "assets.licence_people";
export type SwitchKey = FeatureKey | OptionKey;

interface Switch<K extends SwitchKey> {
  key: K;
  name: string;
  description: string;
  /** Other switches this one cannot work without; they must come earlier in FEATURES. */
  requires?: readonly SwitchKey[];
}

export interface Feature extends Switch<FeatureKey> {
  options: readonly Switch<OptionKey>[];
}

export const FEATURES: readonly Feature[] = [
  {
    key: "employees",
    name: "Employee records",
    description: "The staff list: details, status, department and location.",
    options: [
      {
        key: "employees.reporting_lines",
        name: "Managers and reporting lines",
        description: "Record each employee's manager and see direct reports.",
      },
      {
        key: "employees.import",
        name: "Employee import",
        description: "Add many employees at once from a CSV file.",
      },
      {
        key: "employees.checklists",
        name: "Joining and leaving checklists",
        description: "Tasks for managers and IT when people join, change job or leave.",
      },
      {
        key: "employees.own_checklists",
        name: "Own checklist tasks",
        description: "Change the ready-made tasks to match how the organisation works.",
        requires: ["employees.checklists"],
      },
    ],
  },
  {
    key: "applications",
    name: "Application catalogue",
    description: "The applications the organisation uses.",
    options: [
      {
        key: "applications.owners",
        name: "Application owners",
        description: "Make employees responsible for applications, with a backup.",
        requires: ["employees"],
      },
    ],
  },
  {
    key: "access_requests",
    name: "Access requests",
    description: "Employees ask for applications; approvals and given access are recorded.",
    requires: ["employees", "applications"],
    options: [
      {
        key: "access_requests.manager_approval",
        name: "Manager approval",
        description: "The employee's manager approves first.",
        requires: ["employees.reporting_lines"],
      },
      {
        key: "access_requests.owner_approval",
        name: "Application owner approval",
        description: "The application's owner or backup owner approves.",
        requires: ["applications.owners"],
      },
      {
        key: "access_requests.reviews",
        name: "Access reviews",
        description: "Managers or owners regularly confirm who still needs access.",
      },
      {
        key: "access_requests.import",
        name: "Existing access import",
        description: "Record the access people had before Nexora from a CSV file.",
      },
    ],
  },
  {
    key: "assets",
    name: "IT assets",
    description:
      "A register of laptops, phones, servers and other equipment, and of software licences.",
    options: [
      {
        key: "assets.assignments",
        name: "Equipment per employee",
        description: "Hand equipment to employees, take it back and see who had it.",
        requires: ["employees"],
      },
      {
        key: "assets.own_equipment",
        name: "Own equipment",
        description: "Employees see the equipment they have and are told about changes.",
        requires: ["assets.assignments"],
      },
      {
        key: "assets.purchases",
        name: "Purchase and warranty",
        description: "Record supplier, order, cost and the end of the warranty.",
      },
      {
        key: "assets.import",
        name: "Equipment import",
        description: "Add existing equipment, with who has it, from a CSV file.",
      },
      {
        key: "assets.licences",
        name: "Software licences",
        description: "Record licences for applications: seats, dates and when they end.",
        requires: ["applications"],
      },
      {
        key: "assets.licence_people",
        name: "Licences per employee",
        description: "Record who uses each licence and see free seats.",
        requires: ["assets.licences", "employees"],
      },
    ],
  },
];

/**
 * The feature each permission belongs to. "core" is always on; "planned" permissions
 * exist in roles already, but nothing uses them yet.
 */
export const PERMISSION_FEATURE: Record<PermissionKey, FeatureKey | "core" | "planned"> = {
  "organisation:read": "core",
  "organisation:manage": "core",
  "user:read": "core",
  "user:manage": "core",
  "role:read": "core",
  "role:manage": "core",
  "audit:read": "core",
  "employee:read": "employees",
  "employee:manage": "employees",
  "application:read": "applications",
  "application:manage": "applications",
  "access_request:create": "access_requests",
  "access_request:approve": "access_requests",
  "access_request:provision": "access_requests",
  "asset:read": "assets",
  "asset:manage": "assets",
  "dashboard:read": "planned",
};

const ALL = FEATURES.flatMap((f) => [
  { ...f, parent: null as FeatureKey | null },
  ...f.options.map((o) => ({ ...o, parent: f.key as FeatureKey | null })),
]);

export const ALL_SWITCHES: readonly SwitchKey[] = ALL.map((s) => s.key);

export const switchName = (key: string) => ALL.find((s) => s.key === key)?.name ?? key;

/** Everything a switch depends on directly: its feature and what it requires. */
export function needs(key: SwitchKey): SwitchKey[] {
  const s = ALL.find((x) => x.key === key);
  return [...(s?.parent ? [s.parent] : []), ...(s?.requires ?? [])];
}

export const isSwitchKey = (key: string): key is SwitchKey =>
  (ALL_SWITCHES as readonly string[]).includes(key);

/**
 * The switches that really apply, from what is stored: unknown keys are ignored, and a
 * switch counts only while its feature and everything it requires really apply too.
 */
export function effectiveSwitches(stored: Iterable<string>): Set<SwitchKey> {
  const chosen = new Set(stored);
  const on = new Set<SwitchKey>();
  for (const s of ALL) if (chosen.has(s.key) && needs(s.key).every((k) => on.has(k))) on.add(s.key);
  return on;
}

/** The first switch chosen without something it requires, or null when the choice works. */
export function missingRequirement(
  chosen: ReadonlySet<string>,
): { key: SwitchKey; requires: SwitchKey } | null {
  for (const s of ALL) {
    const requires = s.requires?.find((k) => !chosen.has(k));
    if (chosen.has(s.key) && requires) return { key: s.key, requires };
  }
  return null;
}

/** Whether a permission counts for a tenant with these switches. */
export function permissionAvailable(permission: string, on: ReadonlySet<SwitchKey>): boolean {
  const feature = PERMISSION_FEATURE[permission as PermissionKey] ?? "core";
  return feature === "core" || feature === "planned" || on.has(feature);
}
