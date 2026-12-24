"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { requireActionAccess } from "@/modules/platform/auth/current";
import type { ActionKey } from "@/modules/platform/rbac/access";
import { SLUG_PROBLEM_MESSAGES } from "@/modules/platform/tenants/slug";
import {
  createTenant,
  reactivateTenant,
  resendAdminSetupLink,
  setTenantFeatures,
  suspendTenant,
} from "@/modules/platform/tenants/service";
import { switchName } from "@/modules/platform/features/catalogue";
import { getRequestInfo } from "@/server/request-info";

async function actor(action: Extract<ActionKey, `tenants.${string}`>) {
  // Every action re-checks the caller: never trust that the form came from our page.
  const user = await requireActionAccess(action);
  const { ipAddress } = await getRequestInfo();
  return { actorUserId: user.userId, ipAddress };
}

// ─── Create ───────────────────────────────────────────────────

export interface CreateTenantState {
  fieldErrors?: Partial<
    Record<"name" | "slug" | "organisationName" | "adminName" | "adminEmail", string>
  >;
  values?: Record<string, string>;
}

const CreateTenantInput = z.object({
  name: z.string().trim().min(2, "Enter at least 2 characters.").max(120),
  slug: z.string().trim().toLowerCase(),
  organisationName: z.string().trim().min(2, "Enter at least 2 characters.").max(160),
  adminName: z.string().trim().min(2, "Enter the administrator's name.").max(120),
  adminEmail: z.email("Enter a valid email address.").max(320),
});

export async function createTenantAction(
  _prev: CreateTenantState,
  formData: FormData,
): Promise<CreateTenantState> {
  const who = await actor("tenants.create");
  const values = Object.fromEntries(
    ["name", "slug", "organisationName", "adminName", "adminEmail"].map((k) => [
      k,
      String(formData.get(k) ?? ""),
    ]),
  );

  const parsed = CreateTenantInput.safeParse(values);
  if (!parsed.success) {
    const fieldErrors: CreateTenantState["fieldErrors"] = {};
    for (const issue of parsed.error.issues) {
      const key = issue.path[0] as keyof NonNullable<CreateTenantState["fieldErrors"]>;
      fieldErrors[key] ??= issue.message;
    }
    return { fieldErrors, values };
  }

  const result = await createTenant(parsed.data, who);
  if (!result.ok) {
    return {
      values,
      fieldErrors: {
        slug:
          result.error === "slug_taken"
            ? "This short code is already used by another tenant."
            : SLUG_PROBLEM_MESSAGES[result.problem],
      },
    };
  }

  redirect(
    `/app/platform/tenants/${result.tenantId}?created=${result.invite}&email=${result.emailDelivered ? "sent" : "not-sent"}`,
  );
}

// ─── Suspend / reactivate ─────────────────────────────────────

export interface StatusState {
  error?: string;
}

const StatusInput = z.object({
  tenantId: z.uuid(),
  action: z.enum(["suspend", "reactivate"]),
  reason: z.string().trim().min(5, "Give a reason of at least 5 characters.").max(500),
});

export async function changeTenantStatusAction(
  _prev: StatusState,
  formData: FormData,
): Promise<StatusState> {
  const who = await actor("tenants.changeStatus");
  const parsed = StatusInput.safeParse({
    tenantId: formData.get("tenantId"),
    action: formData.get("action"),
    reason: formData.get("reason"),
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid request." };

  const { tenantId, action, reason } = parsed.data;
  const result =
    action === "suspend"
      ? await suspendTenant({ tenantId, reason }, who)
      : await reactivateTenant({ tenantId, reason }, who);
  if (!result.ok) {
    return {
      error:
        result.error === "not_found"
          ? "Tenant not found."
          : "The tenant's status changed in the meantime. Reload the page.",
    };
  }
  redirect(`/app/platform/tenants/${tenantId}`);
}

// ─── Features (US-122, US-123) ────────────────────────────────

export interface FeaturesState {
  error?: string;
}

export async function setFeaturesAction(
  _prev: FeaturesState,
  formData: FormData,
): Promise<FeaturesState> {
  const who = await actor("tenants.setFeatures");
  const tenantId = z.uuid().safeParse(formData.get("tenantId"));
  if (!tenantId.success) return { error: "Invalid request." };
  const keys = formData.getAll("feature").map(String);
  const result = await setTenantFeatures({ tenantId: tenantId.data, keys }, who);
  if (!result.ok) {
    return {
      error:
        result.error === "not_found"
          ? "Tenant not found."
          : `“${switchName(result.key)}” needs “${switchName(result.requires)}”. Switch that on too, or switch this off.`,
    };
  }
  redirect(`/app/platform/tenants/${tenantId.data}?features=saved`);
}

// ─── Re-send set-up link ──────────────────────────────────────

export async function resendSetupLinkAction(formData: FormData): Promise<void> {
  const who = await actor("tenants.resendSetupLink");
  const tenantId = z.uuid().parse(formData.get("tenantId"));
  const userId = z.uuid().parse(formData.get("userId"));
  const result = await resendAdminSetupLink({ tenantId, userId }, who);
  const flag = !result.ok
    ? "resend=failed"
    : result.emailDelivered
      ? "resend=sent"
      : "resend=not-sent";
  redirect(`/app/platform/tenants/${tenantId}?${flag}`);
}
