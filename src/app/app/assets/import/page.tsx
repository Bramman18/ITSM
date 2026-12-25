import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ImportForm } from "@/components/import-form";
import { PageShell } from "@/components/page-shell";
import { LOADING } from "@/components/record-view";
import { ASSET_COLUMNS, ASSET_EXAMPLE } from "@/modules/assets/import-columns";
import { CATEGORY_LABELS, STATUS_LABELS } from "@/modules/assets/rules";
import { hasFeature, hasPermissions, requirePageAccess } from "@/modules/platform/auth/current";
import { importAssetsAction } from "./actions";

export const metadata: Metadata = { title: "Import equipment" };

export default function ImportAssetsPage() {
  return (
    <Suspense fallback={LOADING}>
      <ImportAssets />
    </Suspense>
  );
}

async function ImportAssets() {
  const user = await requirePageAccess("/app/assets/import");
  if (!hasFeature(user, "assets.import")) notFound();
  return (
    <PageShell title="Import equipment" back={{ href: "/app/assets", label: "Equipment" }}>
      <div className="flex flex-col gap-2 text-sm text-zinc-600 dark:text-zinc-400">
        <p>
          Add the equipment you already have. The file is checked first, and either every row is
          saved or none. Assets whose tag is already in Nexora are skipped and not changed.
        </p>
        <p>Categories: {Object.values(CATEGORY_LABELS).join(", ")}.</p>
        <p>
          Status: {Object.values(STATUS_LABELS).join(", ")}. When it is empty, equipment with an
          employee is in use and the rest is in stock.
        </p>
        {hasFeature(user, "assets.assignments") ? (
          <p>
            Import your employees first, so the equipment can be recorded with the right person.
          </p>
        ) : null}
      </div>
      <ImportForm
        action={importAssetsAction}
        things={["asset", "assets"]}
        columns={ASSET_COLUMNS}
        example={ASSET_EXAMPLE}
        exampleName="nexora-assets-example.csv"
        createMissing={hasPermissions(user, "organisation:manage")}
      />
    </PageShell>
  );
}
