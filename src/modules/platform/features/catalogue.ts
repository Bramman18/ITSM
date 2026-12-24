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

export type FeatureKey = "employees" | "applications";
export type OptionKey = "employees.reporting_lines" | "applications.owners";
export type SwitchKey = FeatureKey | OptionKey;

interface Switch<K extends SwitchKey> {
  key: K;
  name: string;
  description: string;
  /** Another feature this one cannot work without. */
  requires?: FeatureKey;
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
        requires: "employees",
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
  "access_request:create": "planned",
  "access_request:approve": "planned",
  "access_request:provision": "planned",
  "asset:read": "planned",
  "asset:manage": "planned",
  "dashboard:read": "planned",
};

const ALL = FEATURES.flatMap((f) => [
  { ...f, parent: null as FeatureKey | null },
  ...f.options.map((o) => ({ ...o, parent: f.key as FeatureKey | null })),
]);

export const ALL_SWITCHES: readonly SwitchKey[] = ALL.map((s) => s.key);

export const switchName = (key: string) => ALL.find((s) => s.key === key)?.name ?? key;

export const isSwitchKey = (key: string): key is SwitchKey =>
  (ALL_SWITCHES as readonly string[]).includes(key);

/**
 * The switches that really apply, from what is stored: unknown keys are ignored, and an
 * option counts only while its feature, and any feature it requires, is on.
 */
export function effectiveSwitches(stored: Iterable<string>): Set<SwitchKey> {
  const on = new Set(stored);
  return new Set(
    ALL.filter(
      (s) =>
        on.has(s.key) && (!s.parent || on.has(s.parent)) && (!s.requires || on.has(s.requires)),
    ).map((s) => s.key),
  );
}

/** The first switch chosen without the feature it requires, or null when the choice works. */
export function missingRequirement(
  chosen: ReadonlySet<string>,
): { key: SwitchKey; requires: FeatureKey } | null {
  const s = ALL.find((x) => chosen.has(x.key) && x.requires && !chosen.has(x.requires));
  return s?.requires ? { key: s.key, requires: s.requires } : null;
}

/** Whether a permission counts for a tenant with these switches. */
export function permissionAvailable(permission: string, on: ReadonlySet<SwitchKey>): boolean {
  const feature = PERMISSION_FEATURE[permission as PermissionKey] ?? "core";
  return feature === "core" || feature === "planned" || on.has(feature);
}
