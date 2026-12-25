/** Turns stored audit events into readable text for the audit log page. */

const ACTION_LABELS: Record<string, string> = {
  "auth.sign_in": "Signed in",
  "auth.sign_in_failed": "Sign-in failed",
  "auth.account_locked": "Account locked",
  "auth.sign_in_blocked_locked": "Sign-in blocked (locked)",
  "auth.sign_out": "Signed out",
  "auth.session_ended": "Session ended",
  "auth.other_sessions_ended": "Other sessions ended",
  "auth.password_set": "Password set",
  "auth.password_reset_requested": "Password reset requested",
  "auth.password_reset": "Password reset",
  "auth.tenant_switched": "Switched organisation",
  "auth.tenant_switch_denied": "Organisation switch refused",
  "auth.permission_denied": "Access refused",
  "platform.admin_bootstrapped": "Platform administrator set up",
  "platform.tenant_created": "Tenant created",
  "platform.tenant_admin_invited": "Tenant administrator invited",
  "platform.tenant_features_changed": "Features changed",
  "platform.tenant_suspended": "Tenant suspended",
  "platform.tenant_reactivated": "Tenant reactivated",
  "user.invited": "Person invited",
  "user.invitation_resent": "Invitation re-sent",
  "user.invitation_cancelled": "Invitation cancelled",
  "user.suspended": "Person suspended",
  "user.reactivated": "Person reactivated",
  "user.removed": "Person removed",
  "user.sessions_ended": "Person's sessions ended",
  "role.assignment_changed": "Roles changed",
  "organisation.updated": "Organisation profile changed",
  "employee.created": "Employee added",
  "employee.updated": "Employee changed",
  "application.created": "Application added",
  "application.updated": "Application changed",
  "application.access_policy.updated": "Access policy changed",
  "asset.created": "Asset added",
  "asset.updated": "Asset changed",
  "asset.holder.updated": "Asset handed over",
  "asset.status.updated": "Asset status changed",
  "licence.created": "Licence added",
  "licence.updated": "Licence changed",
  "licence.people.updated": "Licence given or taken back",
  "access_request.submitted": "Access requested",
  "access_request.approved": "Access request approved",
  "access_request.rejected": "Access request rejected",
  "access_request.cancelled": "Access request cancelled",
  "access_request.provided": "Access given",
  "access_request.removed": "Access removed",
  "access_request.recorded": "Existing access recorded",
  "access_review.started": "Access review started",
  "access_review.kept": "Access confirmed in review",
  "access_review.marked_for_removal": "Access to be removed after review",
  "access_review.closed": "Access review closed",
  "access_review.cancelled": "Access review cancelled",
  "checklist.started": "Checklist started",
  "checklist.task_done": "Checklist task done",
  "checklist.task_not_needed": "Checklist task not needed",
  "checklist.task_reopened": "Checklist task opened again",
  "checklist.completed": "Checklist completed",
  "checklist.cancelled": "Checklist cancelled",
  "checklist.template_changed": "Checklist tasks changed",
  "department.created": "Department added",
  "department.updated": "Department changed",
  "department.deleted": "Department removed",
  "location.created": "Location added",
  "location.updated": "Location changed",
  "location.deleted": "Location removed",
};

const AREA_LABELS: Record<string, string> = {
  auth: "Sign-in and access",
  platform: "Platform administration",
  user: "People",
  role: "Roles",
  organisation: "Organisation",
  department: "Departments",
  location: "Locations",
  employee: "Employees",
  application: "Applications",
  asset: "Assets",
  licence: "Software licences",
  access_request: "Access requests",
  access_review: "Access reviews",
  checklist: "Joining and leaving checklists",
};

export function actionLabel(action: string): string {
  return ACTION_LABELS[action] ?? action;
}

export function areaLabel(area: string): string {
  return AREA_LABELS[area] ?? area;
}

const MAX_TEXT = 160;

function text(value: unknown): string {
  if (value === null || value === undefined || value === "") return "—";
  const s = Array.isArray(value)
    ? value.map((v) => (typeof v === "string" ? v : JSON.stringify(v))).join(", ")
    : typeof value === "object"
      ? JSON.stringify(value)
      : String(value);
  return s.length > MAX_TEXT ? `${s.slice(0, MAX_TEXT)}…` : s;
}

/**
 * One line per detail. Before/after pairs become "field: old → new"; a record that
 * was only created or removed lists its values; anything else is shown as stored.
 */
export function describeMetadata(metadata: Record<string, unknown>): string[] {
  const lines: string[] = [];
  const before = isRecord(metadata.before) ? metadata.before : null;
  const after = isRecord(metadata.after) ? metadata.after : null;

  if (before && after) {
    for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
      lines.push(`${key}: ${text(before[key])} → ${text(after[key])}`);
    }
  } else if (after || before) {
    for (const [key, value] of Object.entries((after ?? before)!)) {
      if (value !== null && value !== "") lines.push(`${key}: ${text(value)}`);
    }
  } else if (Array.isArray(metadata.before) || Array.isArray(metadata.after)) {
    lines.push(`${text(metadata.before)} → ${text(metadata.after)}`);
  }

  for (const [key, value] of Object.entries(metadata)) {
    if (key === "before" || key === "after") continue;
    lines.push(`${key}: ${text(value)}`);
  }
  return lines;
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

/** Where a record can be opened, when there is a page for it. */
export function recordHref(entityType: string | null, entityId: string | null): string | null {
  if (!entityType || !entityId) return null;
  switch (entityType) {
    case "Department":
      return `/app/organisation/departments/${entityId}`;
    case "Location":
      return `/app/organisation/locations/${entityId}`;
    case "Application":
      return `/app/applications/${entityId}`;
    case "Asset":
      return `/app/assets/${entityId}`;
    case "Licence":
      return `/app/assets/licences/${entityId}`;
    case "Employee":
      return `/app/employees/${entityId}`;
    case "Organisation":
      return "/app/organisation";
    default:
      return null;
  }
}
