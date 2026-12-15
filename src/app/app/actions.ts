"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import {
  clearSessionCookie,
  readSessionCookie,
  requireActionAccess,
} from "@/modules/platform/auth/current";
import { revokeSession, switchTenant } from "@/modules/platform/auth/service";
import { getRequestInfo } from "@/server/request-info";

export async function signOutAction(): Promise<void> {
  const token = await readSessionCookie();
  if (token) {
    const { ipAddress } = await getRequestInfo();
    await revokeSession(token, ipAddress);
  }
  await clearSessionCookie();
  redirect("/sign-in");
}

export async function switchTenantAction(formData: FormData): Promise<void> {
  // Re-check the session inside the action: never trust the form alone.
  const user = await requireActionAccess("session.switchTenant");
  const tenantId = z.uuid().safeParse(formData.get("tenantId"));
  if (tenantId.success) {
    const { ipAddress } = await getRequestInfo();
    await switchTenant({
      sessionId: user.sessionId,
      userId: user.userId,
      tenantId: tenantId.data,
      ipAddress,
    });
  }
  redirect("/app");
}
