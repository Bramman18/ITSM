import type { Metadata } from "next";
import { Suspense } from "react";
import { PageShell } from "@/components/page-shell";
import { requireTenantPermission } from "@/modules/platform/auth/current";
import { countryOptions } from "@/modules/platform/organisation/reference";
import { LocationForm } from "../location-form";

export const metadata: Metadata = { title: "Add location" };

export default function NewLocationPage() {
  return (
    <PageShell
      title="Add location"
      back={{ href: "/app/organisation/locations", label: "Locations" }}
    >
      <Suspense fallback={<p className="text-sm text-zinc-500">Loading…</p>}>
        <NewLocation />
      </Suspense>
    </PageShell>
  );
}

async function NewLocation() {
  await requireTenantPermission("organisation:manage");
  return <LocationForm countries={countryOptions()} />;
}
