import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ImportForm } from "@/components/import-form";
import { PageShell } from "@/components/page-shell";
import { LOADING } from "@/components/record-view";
import { ACCESS_COLUMNS, ACCESS_EXAMPLE } from "@/modules/access-requests/import-columns";
import { hasFeature, requirePageAccess } from "@/modules/platform/auth/current";
import { importAccessAction } from "./actions";

export const metadata: Metadata = { title: "Import existing access" };

export default function ImportAccessPage() {
  return (
    <Suspense fallback={LOADING}>
      <ImportAccess />
    </Suspense>
  );
}

async function ImportAccess() {
  const user = await requirePageAccess("/app/requests/access/import");
  if (!hasFeature(user, "access_requests.import")) notFound();
  return (
    <PageShell
      title="Import existing access"
      back={{ href: "/app/requests/access?view=current", label: "Who has access" }}
    >
      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        Record the access people had before Nexora, so it can be reviewed and removed like any
        other. It is shown as existing access, not as approved. Employees and applications must
        already be in Nexora. Nobody is notified.
      </p>
      <ImportForm
        action={importAccessAction}
        things={["record of access", "records of access"]}
        columns={ACCESS_COLUMNS}
        example={ACCESS_EXAMPLE}
        exampleName="nexora-access-example.csv"
      />
    </PageShell>
  );
}
