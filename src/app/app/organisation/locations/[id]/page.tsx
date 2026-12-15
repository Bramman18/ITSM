import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { PageShell } from "@/components/page-shell";
import { hasPermissions, requirePageAccess } from "@/modules/platform/auth/current";
import { countryName, countryOptions } from "@/modules/platform/organisation/reference";
import { getLocation } from "@/modules/platform/organisation/service";
import { deleteLocationAction } from "../../actions";
import { DeleteForm } from "../../org-client";
import { Detail, DetailGrid, HistoryList, LOADING } from "@/components/record-view";
import { LocationForm } from "../location-form";

export const metadata: Metadata = { title: "Location" };

const LABELS: Record<string, string> = {
  name: "Name",
  addressLine1: "Address line 1",
  addressLine2: "Address line 2",
  city: "City",
  region: "State / region",
  postalCode: "Postal code",
  country: "Country",
};

export default function LocationPage(props: PageProps<"/app/organisation/locations/[id]">) {
  return (
    <Suspense fallback={LOADING}>
      <Location {...props} />
    </Suspense>
  );
}

async function Location({ params, searchParams }: PageProps<"/app/organisation/locations/[id]">) {
  const user = await requirePageAccess("/app/organisation/locations/[id]");
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();

  const [location, query] = await Promise.all([getLocation(user.tenant.id, id), searchParams]);
  if (!location) notFound();
  const canManage = hasPermissions(user, "organisation:manage");
  const { history, id: locationId, ...values } = location;
  const notice = query.created ? "Location added." : query.saved ? "Location saved." : undefined;

  return (
    <PageShell
      title={location.name}
      back={{ href: "/app/organisation/locations", label: "Locations" }}
    >
      {canManage ? (
        <LocationForm
          // Remount after each save so the form starts from the saved values.
          key={JSON.stringify(values)}
          notice={notice}
          id={locationId}
          location={values}
          countries={countryOptions()}
        />
      ) : (
        <DetailGrid>
          <Detail label="Address">
            {[values.addressLine1, values.addressLine2].filter(Boolean).join(", ")}
          </Detail>
          <Detail label="City">{values.city}</Detail>
          <Detail label="State / region">{values.region}</Detail>
          <Detail label="Postal code">{values.postalCode}</Detail>
          <Detail label="Country">{values.country ? countryName(values.country) : null}</Detail>
        </DetailGrid>
      )}

      {canManage ? (
        <section className="flex flex-col gap-2 text-sm">
          <h2 className="font-semibold">Remove location</h2>
          <p className="text-zinc-600 dark:text-zinc-400">
            A location with employees cannot be removed. Its history stays in the audit log.
          </p>
          <DeleteForm
            id={locationId}
            action={deleteLocationAction}
            label="Remove location"
            confirmText={`Remove the location “${location.name}”?`}
          />
        </section>
      ) : null}

      <HistoryList
        entries={history}
        labels={LABELS}
        show={(field, value) => (field === "country" ? countryName(value) : value)}
      />
    </PageShell>
  );
}
