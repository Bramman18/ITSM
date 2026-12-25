"use server";

import { redirect } from "next/navigation";
import type { ImportState } from "@/components/import-form";
import { importAssets } from "@/modules/assets/import";
import { hasPermissions, requireActionAccess } from "@/modules/platform/auth/current";
import { readImportForm } from "@/modules/platform/import/form";
import { getRequestInfo } from "@/server/request-info";

/** Check a file with equipment, or import it (US-306). */
export async function importAssetsAction(
  _prev: ImportState,
  formData: FormData,
): Promise<ImportState> {
  const user = await requireActionAccess("assets.import");
  const { ipAddress } = await getRequestInfo();
  const input = readImportForm(formData);
  if (!input.ok) return { error: input.error };
  const report = await importAssets(
    user.tenant.id,
    {
      text: input.text,
      dateFormat: input.dateFormat,
      createMissing: input.createMissing && hasPermissions(user, "organisation:manage"),
    },
    { actorUserId: user.userId, ipAddress },
    { save: input.save },
  );
  if (report.saved) redirect(`/app/assets?imported=${report.add}`);
  return { report };
}
