"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { requireActionAccess } from "@/modules/platform/auth/current";
import { endMyOtherSessions, endMySession } from "@/modules/platform/auth/sessions";
import { getRequestInfo } from "@/server/request-info";

/** End one of my other sessions (US-110). Only my own sessions can be found. */
export async function endSessionAction(formData: FormData): Promise<void> {
  const user = await requireActionAccess("account.endSession");
  const sessionId = z.uuid().safeParse(formData.get("sessionId"));
  if (!sessionId.success) redirect("/app/account/sessions?ended=failed");
  const { ipAddress } = await getRequestInfo();
  const result = await endMySession(
    {
      userId: user.userId,
      currentSessionId: user.sessionId,
      sessionId: sessionId.data,
      tenantId: user.tenant?.id ?? null,
    },
    ipAddress,
  );
  redirect(`/app/account/sessions?ended=${result.ok ? "1" : "failed"}`);
}

/** End every session except the one in use (US-110). */
export async function endOtherSessionsAction(): Promise<void> {
  const user = await requireActionAccess("account.endOtherSessions");
  const { ipAddress } = await getRequestInfo();
  const { ended } = await endMyOtherSessions(
    { userId: user.userId, currentSessionId: user.sessionId, tenantId: user.tenant?.id ?? null },
    ipAddress,
  );
  redirect(`/app/account/sessions?ended=${ended}`);
}
