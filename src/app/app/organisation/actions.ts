"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireActionAccess } from "@/modules/platform/auth/current";
import type { ActionKey } from "@/modules/platform/rbac/access";
import {
  createDepartment,
  createLocation,
  deleteDepartment,
  deleteLocation,
  updateDepartment,
  updateLocation,
  updateOrganisationProfile,
  type DepartmentError,
  type LocationError,
  type ProfileError,
} from "@/modules/platform/organisation/service";
import { getRequestInfo } from "@/server/request-info";

/** Every change needs organisation:manage, re-checked inside the action. */
async function actor(action: Extract<ActionKey, `organisation.${string}`>) {
  const user = await requireActionAccess(action);
  const { ipAddress } = await getRequestInfo();
  return { tenantId: user.tenant.id, who: { actorUserId: user.userId, ipAddress } };
}

export interface FormState {
  error?: string;
  fieldErrors?: Record<string, string>;
  /** What was submitted, so the form can show it again after an error. */
  values?: Record<string, string>;
  saved?: boolean;
}

// Optional text: trimmed, empty becomes null.
const optional = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Use at most ${max} characters.`)
    .transform((s) => (s === "" ? null : s));
const required = (max: number, message: string) =>
  z.string().trim().min(2, message).max(max, `Use at most ${max} characters.`);
const country = z
  .string()
  .trim()
  .regex(/^([A-Z]{2})?$/, "Choose a country from the list.")
  .transform((s) => (s === "" ? null : s));

function readForm(formData: FormData, keys: readonly string[]): Record<string, string> {
  return Object.fromEntries(keys.map((k) => [k, String(formData.get(k) ?? "")]));
}

function invalid(error: z.ZodError, values: Record<string, string>): FormState {
  const fieldErrors: Record<string, string> = {};
  for (const issue of error.issues) fieldErrors[String(issue.path[0])] ??= issue.message;
  return { fieldErrors, values };
}

// ─── Organisation profile (US-103) ────────────────────────────

const ProfileInput = z.object({
  name: required(120, "Enter the organisation name."),
  legalName: optional(200),
  industry: optional(120),
  country,
  timezone: z.string().trim().min(1, "Choose a time zone.").max(64),
});

const PROFILE_ERRORS: Record<ProfileError, FormState> = {
  not_found: { error: "Your organisation could not be found. Reload the page." },
  name_taken: { fieldErrors: { name: "Another organisation in this tenant has that name." } },
  invalid_country: { fieldErrors: { country: "Choose a country from the list." } },
  invalid_timezone: { fieldErrors: { timezone: "Choose a time zone from the list." } },
};

export async function updateProfileAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const { tenantId, who } = await actor("organisation.updateProfile");
  const values = readForm(formData, ["name", "legalName", "industry", "country", "timezone"]);
  const parsed = ProfileInput.safeParse(values);
  if (!parsed.success) return invalid(parsed.error, values);

  const result = await updateOrganisationProfile(tenantId, parsed.data, who);
  if (!result.ok) return { ...PROFILE_ERRORS[result.error], values };
  refresh();
  return { saved: true };
}

// ─── Departments (US-104) ─────────────────────────────────────

const DepartmentInput = z.object({
  name: required(120, "Enter a department name."),
  code: optional(20),
  costCentre: optional(40),
  parentId: z.union([z.literal("").transform(() => null), z.uuid()]),
});

const DEPARTMENT_ERRORS: Record<DepartmentError, FormState> = {
  not_found: { error: "This department no longer exists." },
  no_organisation: { error: "Your organisation could not be found. Reload the page." },
  name_taken: { fieldErrors: { name: "A department with this name already exists." } },
  parent_not_found: { fieldErrors: { parentId: "That parent department no longer exists." } },
  cycle: {
    fieldErrors: {
      parentId: "A department cannot sit under itself or one of its own sub-departments.",
    },
  },
  has_children: {
    error: "This department has sub-departments. Move or remove them first.",
  },
  has_employees: { error: "Employees are assigned to this department. Move them first." },
  has_assets: { error: "Equipment is recorded in this department. Move it first." },
};

/** "3 employees are assigned …": the count comes from the service. */
function refusal(
  state: FormState,
  { error, count }: { error: string; count?: number },
  what: string,
): FormState {
  if (error !== "has_employees" || count === undefined) return state;
  const people = count === 1 ? "1 employee is" : `${count} employees are`;
  return {
    error: `${people} assigned to this ${what}, including any who have left. Move them first.`,
  };
}

const DEPARTMENT_KEYS = ["name", "code", "costCentre", "parentId"] as const;

export async function saveDepartmentAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const { tenantId, who } = await actor("organisation.saveDepartment");
  const id = String(formData.get("id") ?? "");
  const values = readForm(formData, DEPARTMENT_KEYS);
  const parsed = DepartmentInput.safeParse(values);
  if (!parsed.success) return invalid(parsed.error, values);

  if (!id) {
    const result = await createDepartment(tenantId, parsed.data, who);
    if (!result.ok) return { ...DEPARTMENT_ERRORS[result.error], values };
    redirect(`/app/organisation/departments/${result.id}?created=1`);
  }
  if (!z.uuid().safeParse(id).success) return { error: "Invalid request." };
  const result = await updateDepartment(tenantId, id, parsed.data, who);
  if (!result.ok) return { ...DEPARTMENT_ERRORS[result.error], values };
  // A fresh URL drops any "added" notice and re-renders the history.
  redirect(`/app/organisation/departments/${id}?saved=1`);
}

export async function deleteDepartmentAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const { tenantId, who } = await actor("organisation.deleteDepartment");
  const id = z.uuid().safeParse(formData.get("id"));
  if (!id.success) return { error: "Invalid request." };
  const result = await deleteDepartment(tenantId, id.data, who);
  if (!result.ok) return refusal(DEPARTMENT_ERRORS[result.error], result, "department");
  redirect("/app/organisation/departments?deleted=1");
}

// ─── Locations (US-104) ───────────────────────────────────────

const LocationInput = z.object({
  name: required(120, "Enter a location name."),
  addressLine1: optional(200),
  addressLine2: optional(200),
  city: optional(120),
  region: optional(120),
  postalCode: optional(20),
  country,
});

const LOCATION_ERRORS: Record<LocationError, FormState> = {
  not_found: { error: "This location no longer exists." },
  no_organisation: { error: "Your organisation could not be found. Reload the page." },
  name_taken: { fieldErrors: { name: "A location with this name already exists." } },
  invalid_country: { fieldErrors: { country: "Choose a country from the list." } },
  has_employees: { error: "Employees are assigned to this location. Move them first." },
  has_assets: { error: "Equipment is recorded at this location. Move it first." },
};

const LOCATION_KEYS = [
  "name",
  "addressLine1",
  "addressLine2",
  "city",
  "region",
  "postalCode",
  "country",
] as const;

export async function saveLocationAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { tenantId, who } = await actor("organisation.saveLocation");
  const id = String(formData.get("id") ?? "");
  const values = readForm(formData, LOCATION_KEYS);
  const parsed = LocationInput.safeParse(values);
  if (!parsed.success) return invalid(parsed.error, values);

  if (!id) {
    const result = await createLocation(tenantId, parsed.data, who);
    if (!result.ok) return { ...LOCATION_ERRORS[result.error], values };
    redirect(`/app/organisation/locations/${result.id}?created=1`);
  }
  if (!z.uuid().safeParse(id).success) return { error: "Invalid request." };
  const result = await updateLocation(tenantId, id, parsed.data, who);
  if (!result.ok) return { ...LOCATION_ERRORS[result.error], values };
  redirect(`/app/organisation/locations/${id}?saved=1`);
}

export async function deleteLocationAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const { tenantId, who } = await actor("organisation.deleteLocation");
  const id = z.uuid().safeParse(formData.get("id"));
  if (!id.success) return { error: "Invalid request." };
  const result = await deleteLocation(tenantId, id.data, who);
  if (!result.ok) return refusal(LOCATION_ERRORS[result.error], result, "location");
  redirect("/app/organisation/locations?deleted=1");
}
