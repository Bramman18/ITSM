"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireActionAccess } from "@/modules/platform/auth/current";
import { markAllRead, openNotification } from "@/modules/platform/notifications/service";

/** Mark a notification read and go to its page (US-116). */
export async function openNotificationAction(formData: FormData): Promise<void> {
  const user = await requireActionAccess("notifications.open");
  const id = z.uuid().safeParse(formData.get("notificationId"));
  if (!id.success) redirect("/app/notifications");
  const result = await openNotification({
    tenantId: user.tenant.id,
    userId: user.userId,
    notificationId: id.data,
  });
  // The header's unread count is part of the shared /app layout: refresh it.
  revalidatePath("/app", "layout");
  // The link comes from the stored notification, never from the form.
  redirect(result.ok && result.link ? result.link : "/app/notifications");
}

export async function markAllReadAction(): Promise<void> {
  const user = await requireActionAccess("notifications.markAllRead");
  await markAllRead(user.tenant.id, user.userId);
  revalidatePath("/app", "layout");
  redirect("/app/notifications");
}
