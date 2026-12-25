"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { LicenceFields, LICENCE_FIELDS } from "@/modules/licences/fields";
import {
  createLicence,
  giveLicence,
  takeLicence,
  updateLicence,
  type LicenceError,
} from "@/modules/licences/service";
import { requireActionAccess } from "@/modules/platform/auth/current";
import type { ActionKey } from "@/modules/platform/rbac/access";
import { getRequestInfo } from "@/server/request-info";

export interface LicenceFormState {
  error?: string;
  fieldErrors?: Record<string, string>;
  /** What was submitted, so the form can show it again after an error. */
  values?: Record<string, string>;
}

const ERRORS: Record<LicenceError, LicenceFormState> = {
  feature_off: { error: "This is not available in your organisation." },
  not_found: { error: "This has changed in the meantime. Reload the page." },
  name_taken: { fieldErrors: { name: "This application already has a licence with this name." } },
  application_not_found: { fieldErrors: { applicationId: "Choose an application." } },
  employee_not_found: { fieldErrors: { employeeId: "Choose an employee." } },
  employee_left: { fieldErrors: { employeeId: "That person has left; choose somebody else." } },
  already_has_it: { fieldErrors: { employeeId: "This person already has it." } },
  ended: { error: "This licence has ended. Change its end date first." },
  nobody_to_add: { error: "Everybody with access has a licence by now. Reload the page." },
};

/** Re-check the caller's tenant and permissions inside every action. */
async function actor(action: Extract<ActionKey, `assets.${string}`>) {
  const user = await requireActionAccess(action);
  const { ipAddress } = await getRequestInfo();
  return { tenantId: user.tenant.id, who: { actorUserId: user.userId, ipAddress } };
}

const read = (formData: FormData, keys: readonly string[]) =>
  Object.fromEntries(keys.map((k) => [k, String(formData.get(k) ?? "")]));

const INVALID: LicenceFormState = { error: "Invalid request." };

/** Add (no id) or edit a licence (US-307). */
export async function saveLicenceAction(
  _prev: LicenceFormState,
  formData: FormData,
): Promise<LicenceFormState> {
  const { tenantId, who } = await actor("assets.saveLicence");
  const values = read(formData, LICENCE_FIELDS);
  const parsed = LicenceFields.safeParse(values);
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) fieldErrors[String(issue.path[0])] ??= issue.message;
    return { fieldErrors, values };
  }
  const id = String(formData.get("id") ?? "");
  if (!id) {
    const result = await createLicence(tenantId, parsed.data, who);
    if (!result.ok) return { ...ERRORS[result.error], values };
    redirect(`/app/assets/licences/${result.id}?done=created`);
  }
  if (!z.uuid().safeParse(id).success) return INVALID;
  const result = await updateLicence(tenantId, id, parsed.data, who);
  if (!result.ok) return { ...ERRORS[result.error], values };
  redirect(`/app/assets/licences/${id}?done=saved`);
}

/** Give a licence to one employee (US-308). */
export async function giveLicenceAction(
  _prev: LicenceFormState,
  formData: FormData,
): Promise<LicenceFormState> {
  const { tenantId, who } = await actor("assets.giveLicence");
  const values = read(formData, ["licenceId", "employeeId"]);
  const licenceId = z.uuid().safeParse(values.licenceId);
  if (!licenceId.success) return INVALID;
  const employeeId = z.uuid().safeParse(values.employeeId);
  if (!employeeId.success) return { ...ERRORS.employee_not_found, values };
  const result = await giveLicence(
    tenantId,
    { licenceId: licenceId.data, to: { employeeId: employeeId.data } },
    who,
  );
  if (!result.ok) return { ...ERRORS[result.error], values };
  redirect(`/app/assets/licences/${licenceId.data}?done=given`);
}

/** Give a licence to everybody who has access but no licence (US-309). */
export async function giveLicenceToAllAction(
  _prev: LicenceFormState,
  formData: FormData,
): Promise<LicenceFormState> {
  const { tenantId, who } = await actor("assets.giveLicenceToAll");
  const licenceId = z.uuid().safeParse(formData.get("licenceId"));
  if (!licenceId.success) return INVALID;
  const result = await giveLicence(
    tenantId,
    { licenceId: licenceId.data, to: "everybody_with_access" },
    who,
  );
  if (!result.ok) return ERRORS[result.error];
  redirect(`/app/assets/licences/${licenceId.data}?done=given`);
}

/** Record that somebody no longer uses a licence (US-308). */
export async function takeLicenceAction(
  _prev: LicenceFormState,
  formData: FormData,
): Promise<LicenceFormState> {
  const { tenantId, who } = await actor("assets.takeLicence");
  const parsed = z
    .object({ licenceId: z.uuid(), assignmentId: z.uuid() })
    .safeParse(read(formData, ["licenceId", "assignmentId"]));
  if (!parsed.success) return INVALID;
  const result = await takeLicence(tenantId, parsed.data, who);
  if (!result.ok) return ERRORS[result.error];
  redirect(`/app/assets/licences/${parsed.data.licenceId}?done=taken`);
}
