"use server";

import { redirect } from "next/navigation";
import type { ImportState } from "@/components/import-form";
import { importAccess } from "@/modules/access-requests/import";
import { requireActionAccess } from "@/modules/platform/auth/current";
import { readImportForm } from "@/modules/platform/import/form";
import { getRequestInfo } from "@/server/request-info";

/** Check a file with access from before Nexora, or import it (US-218). */
export async function importAccessAction(
  _prev: ImportState,
  formData: FormData,
): Promise<ImportState> {
  const user = await requireActionAccess("requests.importAccess");
  const { ipAddress } = await getRequestInfo();
  const input = readImportForm(formData);
  if (!input.ok) return { error: input.error };
  const report = await importAccess(
    user.tenant.id,
    { text: input.text, dateFormat: input.dateFormat },
    { actorUserId: user.userId, ipAddress },
    { save: input.save },
  );
  if (report.saved) redirect(`/app/requests/access?view=current&imported=${report.add}`);
  return { report };
}
