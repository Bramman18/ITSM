import type { Metadata } from "next";
import { Suspense } from "react";
import { PageShell } from "@/components/page-shell";
import { requirePageAccess } from "@/modules/platform/auth/current";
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
  await requirePageAccess("/app/organisation/locations/new");
  return <LocationForm countries={countryOptions()} />;
}
