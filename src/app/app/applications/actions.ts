"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import {
  APPLICATION_CATEGORIES,
  APPLICATION_CRITICALITIES,
  APPLICATION_STATUSES,
  createApplication,
  updateApplication,
  type ApplicationError,
} from "@/modules/applications/service";
import { setAccessPolicy } from "@/modules/access-requests/service";
import { requireActionAccess } from "@/modules/platform/auth/current";
import { getRequestInfo } from "@/server/request-info";

export interface FormState {
  error?: string;
  fieldErrors?: Record<string, string>;
  /** What was submitted, so the form can show it again after an error. */
  values?: Record<string, string>;
}

const optional = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Use at most ${max} characters.`)
    .transform((s) => (s === "" ? null : s));
const optionalId = z.union([z.literal("").transform(() => null), z.uuid()]);

const ApplicationInput = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Enter the application name.")
    .max(120, "Use at most 120 characters."),
  description: optional(500),
  category: z.enum(APPLICATION_CATEGORIES, "Choose a category."),
  vendor: optional(120),
  url: optional(500),
  criticality: z.enum(APPLICATION_CRITICALITIES, "Choose a criticality."),
  status: z.enum(APPLICATION_STATUSES, "Choose a status."),
  ownerId: optionalId,
  backupOwnerId: optionalId,
});

const KEYS = Object.keys(ApplicationInput.shape);

const LEFT = "That person has left; choose a current employee.";
const ERRORS: Record<ApplicationError, FormState> = {
  not_found: { error: "This application no longer exists." },
  no_organisation: { error: "Your organisation could not be found. Reload the page." },
  name_taken: { fieldErrors: { name: "An application with this name already exists." } },
  invalid_url: { fieldErrors: { url: "Enter a full web address, starting with https://." } },
  owner_not_found: { fieldErrors: { ownerId: "That employee no longer exists." } },
  owner_exited: { fieldErrors: { ownerId: LEFT } },
  backup_not_found: { fieldErrors: { backupOwnerId: "That employee no longer exists." } },
  backup_exited: { fieldErrors: { backupOwnerId: LEFT } },
  backup_needs_owner: { fieldErrors: { ownerId: "Choose an owner before a backup owner." } },
  same_owner: { fieldErrors: { backupOwnerId: "The backup must be a different person." } },
};

/** Add (no id) or edit an application (US-206, US-208). */
export async function saveApplicationAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const user = await requireActionAccess("applications.save");
  const { ipAddress } = await getRequestInfo();
  const who = { actorUserId: user.userId, ipAddress };
  const tenantId = user.tenant.id;

  const values = Object.fromEntries(KEYS.map((k) => [k, String(formData.get(k) ?? "")]));
  const parsed = ApplicationInput.safeParse(values);
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) fieldErrors[String(issue.path[0])] ??= issue.message;
    return { fieldErrors, values };
  }

  const id = String(formData.get("id") ?? "");
  if (!id) {
    const result = await createApplication(tenantId, parsed.data, who);
    if (!result.ok) return { ...ERRORS[result.error], values };
    redirect(`/app/applications/${result.id}?created=1`);
  }
  if (!z.uuid().safeParse(id).success) return { error: "Invalid request." };
  const result = await updateApplication(tenantId, id, parsed.data, who);
  if (!result.ok) return { ...ERRORS[result.error], values };
  // A fresh URL drops any "added" notice and re-renders the details and history.
  redirect(`/app/applications/${id}?saved=1`);
}

/** Who may request the application and who approves (US-210). */
export async function saveAccessPolicyAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const user = await requireActionAccess("applications.saveAccessPolicy");
  const { ipAddress } = await getRequestInfo();
  const id = z.uuid().safeParse(formData.get("id"));
  if (!id.success) return { error: "Invalid request." };
  const checked = (name: string) => formData.get(name) === "on";
  const result = await setAccessPolicy(
    user.tenant.id,
    id.data,
    {
      requestable: checked("requestable"),
      managerApproval: checked("managerApproval"),
      ownerApproval: checked("ownerApproval"),
    },
    { actorUserId: user.userId, ipAddress },
  );
  if (!result.ok) return { error: "The access policy could not be saved. Reload the page." };
  redirect(`/app/applications/${id.data}?policy=saved`);
}
