import {
  ACTION_ACCESS,
  API_ACCESS,
  PAGE_ACCESS,
  describeAccess,
  outcome,
  type Access,
  type Outcome,
  type Subject,
} from "./access";
import { SYSTEM_ROLES } from "./catalogue";

/**
 * The expected result of every page, action and API route for every kind of caller.
 * Published as docs/07-security/route-access.md and checked by tests against both
 * that document and the real guards.
 */

export interface MatrixSubject {
  /** Column heading. */
  label: string;
  /** System role key, when the subject is a member of an organisation with that role. */
  roleKey: string | null;
  subject: Subject;
}

export const MATRIX_SUBJECTS: MatrixSubject[] = [
  {
    label: "Anonymous",
    roleKey: null,
    subject: { signedIn: false, isPlatformAdmin: false, hasTenant: false, permissions: [] },
  },
  {
    label: "No organisation",
    roleKey: null,
    subject: { signedIn: true, isPlatformAdmin: false, hasTenant: false, permissions: [] },
  },
  {
    label: "Platform admin",
    roleKey: null,
    subject: { signedIn: true, isPlatformAdmin: true, hasTenant: false, permissions: [] },
  },
  ...SYSTEM_ROLES.map((r) => ({
    label: r.name,
    roleKey: r.key,
    subject: {
      signedIn: true,
      isPlatformAdmin: false,
      hasTenant: true,
      permissions: r.permissions,
    },
  })),
];

export const OUTCOME_SYMBOLS: Record<Outcome, string> = {
  allow: "✓",
  not_found: "404",
  sign_in: "sign-in",
  choose_org: "choose org",
};

export interface MatrixTarget {
  kind: "page" | "action" | "api";
  name: string;
  access: Access;
}

export const MATRIX_TARGETS: MatrixTarget[] = [
  ...Object.entries(PAGE_ACCESS).map(([name, access]) => ({ kind: "page" as const, name, access })),
  ...Object.entries(ACTION_ACCESS).map(([name, access]) => ({
    kind: "action" as const,
    name,
    access,
  })),
  ...Object.entries(API_ACCESS).map(([name, access]) => ({ kind: "api" as const, name, access })),
];

/** Markdown table rows: target, rule, then one cell per subject. */
export function matrixRows(): string[][] {
  return MATRIX_TARGETS.map((t) => [
    `\`${t.name}\``,
    describeAccess(t.access),
    ...MATRIX_SUBJECTS.map((s) => OUTCOME_SYMBOLS[outcome(t.access, s.subject)]),
  ]);
}

export function matrixHeader(): string[] {
  return ["Page / action", "Needs", ...MATRIX_SUBJECTS.map((s) => s.label)];
}
