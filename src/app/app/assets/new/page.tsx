import type { Metadata } from "next";
import { Suspense } from "react";
import { PageShell } from "@/components/page-shell";
import { LOADING } from "@/components/record-view";
import { lastCurrency } from "@/modules/assets/queries";
import { hasFeature, requirePageAccess } from "@/modules/platform/auth/current";
import { listDepartments, listLocations } from "@/modules/platform/organisation/service";
import { parentOptions } from "../../organisation/departments/tree";
import { AssetForm } from "../asset-forms";

export const metadata: Metadata = { title: "Add equipment" };

export default function NewAssetPage() {
  return (
    <Suspense fallback={LOADING}>
      <NewAsset />
    </Suspense>
  );
}

async function NewAsset() {
  const user = await requirePageAccess("/app/assets/new");
  const tenantId = user.tenant.id;
  const showPurchase = hasFeature(user, "assets.purchases");
  const [departments, locations, currency] = await Promise.all([
    listDepartments(tenantId),
    listLocations(tenantId),
    showPurchase ? lastCurrency(tenantId) : null,
  ]);
  return (
    <PageShell title="Add equipment" back={{ href: "/app/assets", label: "Equipment" }}>
      <AssetForm
        asset={{ currency }}
        departments={parentOptions(departments)}
        locations={locations.map((l) => ({ value: l.id, label: l.name }))}
        showPurchase={showPurchase}
      />
    </PageShell>
  );
}
