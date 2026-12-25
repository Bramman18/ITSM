"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { AssetFields, ASSET_FIELDS } from "@/modules/assets/fields";
import { ASSET_STATUSES, FIRST_STATUSES, NOTE_MAX } from "@/modules/assets/rules";
import {
  changeStatus,
  createAsset,
  handOver,
  updateAsset,
  type AssetError,
} from "@/modules/assets/service";
import { requireActionAccess } from "@/modules/platform/auth/current";
import { Day } from "@/modules/platform/fields";
import type { ActionKey } from "@/modules/platform/rbac/access";
import { getRequestInfo } from "@/server/request-info";

export interface AssetFormState {
  error?: string;
  fieldErrors?: Record<string, string>;
  /** What was submitted, so the form can show it again after an error. */
  values?: Record<string, string>;
}

const ERRORS: Record<AssetError, AssetFormState> = {
  feature_off: { error: "This is not available in your organisation." },
  not_found: { error: "This asset no longer exists." },
  no_organisation: { error: "Your organisation could not be found. Reload the page." },
  tag_taken: { fieldErrors: { tag: "Another asset has this tag." } },
  serial_taken: { fieldErrors: { serialNumber: "Another asset has this serial number." } },
  department_not_found: { fieldErrors: { departmentId: "That department no longer exists." } },
  location_not_found: { fieldErrors: { locationId: "That location no longer exists." } },
  employee_not_found: { fieldErrors: { employeeId: "Choose an employee." } },
  employee_left: { fieldErrors: { employeeId: "That person has left; choose somebody else." } },
  same_holder: { fieldErrors: { employeeId: "This person already has it." } },
  not_available: {
    error: "Lost or retired equipment cannot be handed over. Change its status first.",
  },
  date_in_future: { fieldErrors: { date: "Choose today or an earlier day." } },
  date_too_early: {
    fieldErrors: { date: "Somebody else had it on that day. Choose a later one." },
  },
  changed_meanwhile: { error: "Somebody changed this asset in the meantime. Reload the page." },
  same_status: { fieldErrors: { status: "Choose a different status." } },
  reason_required: { fieldErrors: { note: "Write what happened: it is needed for this." } },
};

/** Re-check the caller's tenant and permissions inside every action. */
async function actor(action: Extract<ActionKey, `assets.${string}`>) {
  const user = await requireActionAccess(action);
  const { ipAddress } = await getRequestInfo();
  return { tenantId: user.tenant.id, who: { actorUserId: user.userId, ipAddress } };
}

const read = (formData: FormData, keys: readonly string[]) =>
  Object.fromEntries(keys.map((k) => [k, String(formData.get(k) ?? "")]));

function invalid(error: z.ZodError, values: Record<string, string>): AssetFormState {
  const fieldErrors: Record<string, string> = {};
  for (const issue of error.issues) fieldErrors[String(issue.path[0])] ??= issue.message;
  return { fieldErrors, values };
}

/** Add (no id) or edit an asset (US-301, US-304). */
export async function saveAssetAction(
  _prev: AssetFormState,
  formData: FormData,
): Promise<AssetFormState> {
  const { tenantId, who } = await actor("assets.save");
  const values = read(formData, [...ASSET_FIELDS, "status"]);
  const parsed = AssetFields.safeParse(values);
  if (!parsed.success) return invalid(parsed.error, values);

  const id = String(formData.get("id") ?? "");
  if (!id) {
    const status = z.enum(FIRST_STATUSES).safeParse(values.status);
    if (!status.success) return { fieldErrors: { status: "Choose a status." }, values };
    const result = await createAsset(tenantId, parsed.data, status.data, who);
    if (!result.ok) return { ...ERRORS[result.error], values };
    redirect(`/app/assets/${result.id}?done=created`);
  }
  if (!z.uuid().safeParse(id).success) return { error: "Invalid request." };
  const result = await updateAsset(tenantId, id, parsed.data, who);
  if (!result.ok) return { ...ERRORS[result.error], values };
  redirect(`/app/assets/${id}?done=saved`);
}

const Note = z
  .string()
  .trim()
  .max(NOTE_MAX, `Use at most ${NOTE_MAX} characters.`)
  .transform((s) => s || null);
const Target = { assetId: z.uuid(), seen: z.string().max(80), note: Note };

/** Hand an asset to an employee (US-302). */
export async function handOverAction(
  _prev: AssetFormState,
  formData: FormData,
): Promise<AssetFormState> {
  const { tenantId, who } = await actor("assets.handOver");
  const values = read(formData, ["assetId", "seen", "employeeId", "date", "note"]);
  const parsed = z
    .object({ ...Target, employeeId: z.uuid("Choose an employee."), date: Day })
    .safeParse(values);
  if (!parsed.success) return invalid(parsed.error, values);
  const result = await handOver(tenantId, parsed.data, who);
  if (!result.ok) return { ...ERRORS[result.error], values };
  redirect(`/app/assets/${parsed.data.assetId}?done=handed_over`);
}

/** Take back, repair, report lost, retire or bring back (US-303). */
export async function changeStatusAction(
  _prev: AssetFormState,
  formData: FormData,
): Promise<AssetFormState> {
  const { tenantId, who } = await actor("assets.changeStatus");
  const values = read(formData, ["assetId", "seen", "status", "note"]);
  const parsed = z
    .object({ ...Target, status: z.enum(ASSET_STATUSES, "Choose a status.") })
    .safeParse(values);
  if (!parsed.success) return invalid(parsed.error, values);
  const result = await changeStatus(tenantId, parsed.data, who);
  if (!result.ok) return { ...ERRORS[result.error], values };
  redirect(`/app/assets/${parsed.data.assetId}?done=status`);
}
