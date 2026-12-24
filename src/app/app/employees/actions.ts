"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { requireActionAccess } from "@/modules/platform/auth/current";
import {
  EMPLOYEE_STATUSES,
  EMPLOYMENT_TYPES,
  createEmployee,
  updateEmployee,
  type EmployeeError,
} from "@/modules/employees/service";
import { linkAccount, linkMatchingAccounts, type LinkError } from "@/modules/employees/accounts";
import { getRequestInfo } from "@/server/request-info";

export interface FormState {
  error?: string;
  fieldErrors?: Record<string, string>;
  /** What was submitted, so the form can show it again after an error. */
  values?: Record<string, string>;
}

const EMPLOYEE_KEYS = [
  "employeeNumber",
  "firstName",
  "lastName",
  "workEmail",
  "jobTitle",
  "employmentType",
  "status",
  "startDate",
  "exitDate",
  "departmentId",
  "locationId",
  "managerId",
] as const;

const optional = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Use at most ${max} characters.`)
    .transform((s) => (s === "" ? null : s));
const optionalId = z.union([z.literal("").transform(() => null), z.uuid()]);
const date = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Enter a date.")
  .refine((s) => !Number.isNaN(Date.parse(`${s}T00:00:00Z`)), "Enter a real date.")
  .refine((s) => s >= "1900-01-01" && s <= "2100-12-31", "Enter a date between 1900 and 2100.");

const EmployeeInput = z.object({
  employeeNumber: z
    .string()
    .trim()
    .min(1, "Enter the employee ID.")
    .max(40, "Use at most 40 characters.")
    .regex(/^[\w\-./]+$/, "Use letters, numbers, - _ . or / only."),
  firstName: z.string().trim().min(1, "Enter the first name.").max(80),
  lastName: z.string().trim().min(1, "Enter the last name.").max(80),
  workEmail: z.union([
    z.literal("").transform(() => null),
    z.email("Enter a valid email address.").max(254),
  ]),
  jobTitle: optional(120),
  employmentType: z.enum(EMPLOYMENT_TYPES, "Choose an employment type."),
  status: z.enum(EMPLOYEE_STATUSES, "Choose a status."),
  startDate: date,
  exitDate: z.union([z.literal("").transform(() => null), date]),
  departmentId: optionalId,
  locationId: optionalId,
  managerId: optionalId,
});

const ERRORS: Record<EmployeeError, FormState> = {
  not_found: { error: "This employee no longer exists." },
  no_organisation: { error: "Your organisation could not be found. Reload the page." },
  number_taken: { fieldErrors: { employeeNumber: "Another employee already has this ID." } },
  email_taken: { fieldErrors: { workEmail: "Another employee already has this email." } },
  department_not_found: { fieldErrors: { departmentId: "That department no longer exists." } },
  location_not_found: { fieldErrors: { locationId: "That location no longer exists." } },
  manager_not_found: { fieldErrors: { managerId: "That manager no longer exists." } },
  manager_exited: {
    fieldErrors: { managerId: "That person has left; choose a current employee." },
  },
  self_manager: { fieldErrors: { managerId: "An employee cannot be their own manager." } },
  cycle: {
    fieldErrors: {
      managerId: "This would create a loop: the chosen manager reports to this employee.",
    },
  },
  owns_applications: { fieldErrors: { status: "This employee is responsible for applications." } },
  has_reports: { fieldErrors: { status: "This employee still manages people." } },
  exit_date_required: { fieldErrors: { exitDate: "Enter the exit date." } },
  exit_date_not_allowed: {
    fieldErrors: { exitDate: "Only employees who have left have an exit date." },
  },
  exit_before_start: {
    fieldErrors: { exitDate: "The exit date cannot be before the start date." },
  },
};

function failure(error: EmployeeError, count: number | undefined): FormState {
  if (error === "has_reports" && count) {
    const people = count === 1 ? "1 person reports" : `${count} people report`;
    return {
      fieldErrors: {
        status: `${people} to this employee. Give them a new manager before marking this employee as left.`,
      },
    };
  }
  if (error === "owns_applications" && count) {
    const apps = count === 1 ? "1 active application" : `${count} active applications`;
    return {
      fieldErrors: {
        status: `This employee is responsible for ${apps}. Choose new owners before marking them as left.`,
      },
    };
  }
  return ERRORS[error];
}

/** Add (no id) or edit an employee (US-201, US-203, US-204). */
export async function saveEmployeeAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireActionAccess("employees.save");
  const { ipAddress } = await getRequestInfo();
  const who = { actorUserId: user.userId, ipAddress };
  const tenantId = user.tenant.id;

  const values = Object.fromEntries(
    EMPLOYEE_KEYS.map((k) => [k, String(formData.get(k) ?? "")]),
  ) as Record<(typeof EMPLOYEE_KEYS)[number], string>;
  const parsed = EmployeeInput.safeParse(values);
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) fieldErrors[String(issue.path[0])] ??= issue.message;
    return { fieldErrors, values };
  }

  const id = String(formData.get("id") ?? "");
  if (!id) {
    const result = await createEmployee(tenantId, parsed.data, who);
    if (!result.ok) return { ...failure(result.error, result.count), values };
    redirect(`/app/employees/${result.id}?created=1`);
  }
  if (!z.uuid().safeParse(id).success) return { error: "Invalid request." };
  const result = await updateEmployee(tenantId, id, parsed.data, who);
  if (!result.ok) return { ...failure(result.error, result.count), values };
  // A fresh URL drops any "added" notice and re-renders the details and history.
  redirect(`/app/employees/${id}?saved=1`);
}

const LINK_ERRORS: Record<LinkError, string> = {
  not_found: "This employee no longer exists.",
  account_not_found: "That person is no longer a member of your organisation.",
  account_taken: "That account is already linked to another employee.",
};

/** Link, change or remove the employee's sign-in account (US-209). */
export async function linkAccountAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireActionAccess("employees.linkAccount");
  const { ipAddress } = await getRequestInfo();
  const input = z
    .object({ id: z.uuid(), userId: optionalId })
    .safeParse({ id: formData.get("id"), userId: formData.get("userId") });
  if (!input.success) return { error: "Invalid request." };
  const result = await linkAccount(
    user.tenant.id,
    { employeeId: input.data.id, userId: input.data.userId },
    { actorUserId: user.userId, ipAddress },
  );
  if (!result.ok) return { error: LINK_ERRORS[result.error] };
  redirect(`/app/employees/${input.data.id}?account=saved`);
}

/** Link every employee whose work email equals the email of an unlinked account. */
export async function linkMatchingAction(): Promise<void> {
  const user = await requireActionAccess("employees.linkMatching");
  const { ipAddress } = await getRequestInfo();
  const linked = await linkMatchingAccounts(user.tenant.id, {
    actorUserId: user.userId,
    ipAddress,
  });
  redirect(`/app/employees?linked=${linked}`);
}
