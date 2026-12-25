import type { PermissionKey } from "./catalogue";

/**
 * Who may open each page and run each server action (US-113). This is the single
 * source of truth: the guards in `auth/current.ts` read it, and tests check that
 * every page and action in `src/app` is listed and calls its guard.
 */

export type Access =
  /** Anyone, signed in or not (sign-in, password pages). */
  | { kind: "public" }
  /** Any signed-in user, with or without an active organisation. */
  | { kind: "signed_in" }
  /** Platform super administrators only. */
  | { kind: "platform_admin" }
  /** A signed-in user with an active organisation and every listed permission. */
  | { kind: "tenant"; permissions: readonly PermissionKey[] };

const pub = { kind: "public" } as const;
const signedIn = { kind: "signed_in" } as const;
const platform = { kind: "platform_admin" } as const;
const tenant = (...permissions: PermissionKey[]) => ({ kind: "tenant", permissions }) as const;

/** Every page, keyed by its route as in `src/app` (dynamic segments in brackets). */
export const PAGE_ACCESS = {
  "/": pub,
  "/sign-in": pub,
  "/set-password": pub,
  "/forgot-password": pub,
  "/reset-password": pub,
  "/app": signedIn,
  "/app/account/sessions": signedIn,
  "/app/people": tenant("user:read"),
  "/app/people/invite": tenant("user:manage", "role:manage"),
  "/app/people/[userId]": tenant("user:read"),
  "/app/employees": tenant("employee:read"),
  "/app/employees/new": tenant("employee:manage"),
  "/app/employees/import": tenant("employee:manage"),
  // Which tasks and checklists a person sees is checked per checklist (US-220).
  "/app/employees/checklists": tenant("employee:read"),
  "/app/employees/checklists/tasks": tenant("employee:manage"),
  "/app/employees/checklists/[id]": tenant("employee:read"),
  "/app/employees/[id]": tenant("employee:read"),
  "/app/applications": tenant("application:read"),
  "/app/applications/new": tenant("application:manage"),
  "/app/applications/[id]": tenant("application:read"),
  "/app/assets": tenant("asset:read"),
  "/app/assets/new": tenant("asset:manage"),
  "/app/assets/import": tenant("asset:manage"),
  "/app/assets/licences": tenant("asset:read"),
  "/app/assets/licences/new": tenant("asset:manage"),
  "/app/assets/licences/[id]": tenant("asset:read"),
  "/app/assets/[id]": tenant("asset:read"),
  "/app/requests": tenant("access_request:create"),
  "/app/requests/new": tenant("access_request:create"),
  "/app/requests/approvals": tenant("access_request:approve"),
  "/app/requests/access": tenant("access_request:provision"),
  "/app/requests/access/import": tenant("access_request:approve", "access_request:provision"),
  "/app/requests/reviews": tenant("access_request:approve"),
  "/app/requests/reviews/new": tenant("access_request:approve", "access_request:provision"),
  // What a person sees of a review is checked per employee (US-215 criterion 1).
  "/app/requests/reviews/[id]": tenant("access_request:approve"),
  // Which requests a person may open is checked per request (US-211 criterion 5).
  "/app/requests/[id]": tenant("access_request:create"),
  "/app/organisation": tenant("organisation:read"),
  "/app/organisation/departments": tenant("organisation:read"),
  "/app/organisation/departments/new": tenant("organisation:manage"),
  "/app/organisation/departments/[id]": tenant("organisation:read"),
  "/app/organisation/locations": tenant("organisation:read"),
  "/app/organisation/locations/new": tenant("organisation:manage"),
  "/app/organisation/locations/[id]": tenant("organisation:read"),
  "/app/audit": tenant("audit:read"),
  // Notifications belong to an organisation, so they need an active one (no permission).
  "/app/notifications": tenant(),
  "/app/platform/tenants": platform,
  "/app/platform/tenants/new": platform,
  "/app/platform/tenants/[id]": platform,
} as const satisfies Record<string, Access>;

export type PageRoute = keyof typeof PAGE_ACCESS;

/**
 * Every server action. `file` is the actions file under `src/app` and `fn` the
 * exported function, so tests can find each one in the source.
 */
export const ACTION_ACCESS = {
  "auth.signIn": { file: "(auth)/sign-in/actions.ts", fn: "signInAction", ...pub },
  "auth.setPassword": { file: "(auth)/set-password/actions.ts", fn: "setPasswordAction", ...pub },
  "auth.forgotPassword": {
    file: "(auth)/forgot-password/actions.ts",
    fn: "forgotPasswordAction",
    ...pub,
  },
  "auth.resetPassword": {
    file: "(auth)/reset-password/actions.ts",
    fn: "resetPasswordAction",
    ...pub,
  },
  // Signing out must work even when the session has already expired.
  "session.signOut": { file: "app/actions.ts", fn: "signOutAction", ...pub },
  "session.switchTenant": { file: "app/actions.ts", fn: "switchTenantAction", ...signedIn },
  "account.endSession": {
    file: "app/account/sessions/actions.ts",
    fn: "endSessionAction",
    ...signedIn,
  },
  "account.endOtherSessions": {
    file: "app/account/sessions/actions.ts",
    fn: "endOtherSessionsAction",
    ...signedIn,
  },
  "people.invite": {
    file: "app/people/actions.ts",
    fn: "inviteAction",
    ...tenant("user:manage", "role:manage"),
  },
  "people.setRoles": {
    file: "app/people/actions.ts",
    fn: "setRolesAction",
    ...tenant("role:manage"),
  },
  "people.resendInvitation": {
    file: "app/people/actions.ts",
    fn: "resendInvitationAction",
    ...tenant("user:manage"),
  },
  "people.cancelInvitation": {
    file: "app/people/actions.ts",
    fn: "cancelInvitationAction",
    ...tenant("user:manage"),
  },
  "notifications.open": {
    file: "app/notifications/actions.ts",
    fn: "openNotificationAction",
    ...tenant(),
  },
  "notifications.markAllRead": {
    file: "app/notifications/actions.ts",
    fn: "markAllReadAction",
    ...tenant(),
  },
  "people.endSessions": {
    file: "app/people/actions.ts",
    fn: "endSessionsAction",
    ...tenant("user:manage"),
  },
  "people.changeMember": {
    file: "app/people/actions.ts",
    fn: "changeMemberAction",
    ...tenant("user:manage"),
  },
  "employees.save": {
    file: "app/employees/actions.ts",
    fn: "saveEmployeeAction",
    ...tenant("employee:manage"),
  },
  // Adding missing departments and locations also needs `organisation:manage` (US-217).
  "employees.import": {
    file: "app/employees/import/actions.ts",
    fn: "importEmployeesAction",
    ...tenant("employee:manage"),
  },
  "employees.linkAccount": {
    file: "app/employees/actions.ts",
    fn: "linkAccountAction",
    ...tenant("employee:manage", "user:manage"),
  },
  "employees.linkMatching": {
    file: "app/employees/actions.ts",
    fn: "linkMatchingAction",
    ...tenant("employee:manage", "user:manage"),
  },
  "checklists.start": {
    file: "app/employees/checklists/actions.ts",
    fn: "startChecklistAction",
    ...tenant("employee:manage"),
  },
  "checklists.setTask": {
    file: "app/employees/checklists/actions.ts",
    fn: "setTaskAction",
    ...tenant("employee:read"),
  },
  "checklists.cancel": {
    file: "app/employees/checklists/actions.ts",
    fn: "cancelChecklistAction",
    ...tenant("employee:manage"),
  },
  "checklists.saveTemplate": {
    file: "app/employees/checklists/actions.ts",
    fn: "saveTemplateAction",
    ...tenant("employee:manage"),
  },
  "applications.saveAccessPolicy": {
    file: "app/applications/actions.ts",
    fn: "saveAccessPolicyAction",
    ...tenant("application:manage"),
  },
  "requests.submit": {
    file: "app/requests/actions.ts",
    fn: "submitRequestAction",
    ...tenant("access_request:create"),
  },
  "requests.cancel": {
    file: "app/requests/actions.ts",
    fn: "cancelRequestAction",
    ...tenant("access_request:create"),
  },
  "requests.decide": {
    file: "app/requests/actions.ts",
    fn: "decideRequestAction",
    ...tenant("access_request:approve"),
  },
  "requests.provide": {
    file: "app/requests/actions.ts",
    fn: "provideAccessAction",
    ...tenant("access_request:provision"),
  },
  "requests.remove": {
    file: "app/requests/actions.ts",
    fn: "removeAccessAction",
    ...tenant("access_request:provision"),
  },
  "requests.importAccess": {
    file: "app/requests/access/import/actions.ts",
    fn: "importAccessAction",
    ...tenant("access_request:approve", "access_request:provision"),
  },
  "requests.startReview": {
    file: "app/requests/reviews/actions.ts",
    fn: "startReviewAction",
    ...tenant("access_request:approve", "access_request:provision"),
  },
  "requests.decideReview": {
    file: "app/requests/reviews/actions.ts",
    fn: "decideReviewAction",
    ...tenant("access_request:approve"),
  },
  "requests.closeReview": {
    file: "app/requests/reviews/actions.ts",
    fn: "closeReviewAction",
    ...tenant("access_request:approve", "access_request:provision"),
  },
  "requests.cancelReview": {
    file: "app/requests/reviews/actions.ts",
    fn: "cancelReviewAction",
    ...tenant("access_request:approve", "access_request:provision"),
  },
  "assets.save": {
    file: "app/assets/actions.ts",
    fn: "saveAssetAction",
    ...tenant("asset:manage"),
  },
  // Adding missing departments and locations also needs `organisation:manage` (US-306).
  "assets.import": {
    file: "app/assets/import/actions.ts",
    fn: "importAssetsAction",
    ...tenant("asset:manage"),
  },
  "assets.handOver": {
    file: "app/assets/actions.ts",
    fn: "handOverAction",
    ...tenant("asset:manage"),
  },
  "assets.changeStatus": {
    file: "app/assets/actions.ts",
    fn: "changeStatusAction",
    ...tenant("asset:manage"),
  },
  "assets.saveLicence": {
    file: "app/assets/licences/actions.ts",
    fn: "saveLicenceAction",
    ...tenant("asset:manage"),
  },
  "assets.giveLicence": {
    file: "app/assets/licences/actions.ts",
    fn: "giveLicenceAction",
    ...tenant("asset:manage"),
  },
  "assets.giveLicenceToAll": {
    file: "app/assets/licences/actions.ts",
    fn: "giveLicenceToAllAction",
    ...tenant("asset:manage"),
  },
  "assets.takeLicence": {
    file: "app/assets/licences/actions.ts",
    fn: "takeLicenceAction",
    ...tenant("asset:manage"),
  },
  "applications.save": {
    file: "app/applications/actions.ts",
    fn: "saveApplicationAction",
    ...tenant("application:manage"),
  },
  "organisation.updateProfile": {
    file: "app/organisation/actions.ts",
    fn: "updateProfileAction",
    ...tenant("organisation:manage"),
  },
  "organisation.saveDepartment": {
    file: "app/organisation/actions.ts",
    fn: "saveDepartmentAction",
    ...tenant("organisation:manage"),
  },
  "organisation.deleteDepartment": {
    file: "app/organisation/actions.ts",
    fn: "deleteDepartmentAction",
    ...tenant("organisation:manage"),
  },
  "organisation.saveLocation": {
    file: "app/organisation/actions.ts",
    fn: "saveLocationAction",
    ...tenant("organisation:manage"),
  },
  "organisation.deleteLocation": {
    file: "app/organisation/actions.ts",
    fn: "deleteLocationAction",
    ...tenant("organisation:manage"),
  },
  "tenants.create": {
    file: "app/platform/tenants/actions.ts",
    fn: "createTenantAction",
    ...platform,
  },
  "tenants.changeStatus": {
    file: "app/platform/tenants/actions.ts",
    fn: "changeTenantStatusAction",
    ...platform,
  },
  "tenants.setFeatures": {
    file: "app/platform/tenants/actions.ts",
    fn: "setFeaturesAction",
    ...platform,
  },
  "tenants.resendSetupLink": {
    file: "app/platform/tenants/actions.ts",
    fn: "resendSetupLinkAction",
    ...platform,
  },
} as const satisfies Record<string, Access & { file: string; fn: string }>;

export type ActionKey = keyof typeof ACTION_ACCESS;

/** Route handlers under `src/app/api`. */
export const API_ACCESS = {
  "/api/health": pub,
} as const satisfies Record<string, Access>;

/** The facts about a caller that access depends on. */
export interface Subject {
  signedIn: boolean;
  isPlatformAdmin: boolean;
  hasTenant: boolean;
  permissions: readonly string[];
}

/**
 * What happens when a subject reaches a page or action:
 * - `allow`: it runs;
 * - `sign_in`: not signed in, sent to the sign-in page;
 * - `choose_org`: signed in without an active organisation, sent home to choose one;
 * - `not_found`: signed in but not allowed; answered "not found" and audited.
 */
export type Outcome = "allow" | "sign_in" | "choose_org" | "not_found";

export function outcome(access: Access, s: Subject): Outcome {
  if (access.kind === "public") return "allow";
  if (!s.signedIn) return "sign_in";
  switch (access.kind) {
    case "signed_in":
      return "allow";
    case "platform_admin":
      return s.isPlatformAdmin ? "allow" : "not_found";
    case "tenant":
      if (!s.hasTenant) return "choose_org";
      return access.permissions.every((p) => s.permissions.includes(p)) ? "allow" : "not_found";
  }
}

export function describeAccess(access: Access): string {
  switch (access.kind) {
    case "public":
      return "Anyone";
    case "signed_in":
      return "Any signed-in user";
    case "platform_admin":
      return "Platform administrator";
    case "tenant":
      return access.permissions.map((p) => `\`${p}\``).join(" + ");
  }
}
