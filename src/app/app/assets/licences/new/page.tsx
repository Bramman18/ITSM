import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PageShell } from "@/components/page-shell";
import { LOADING } from "@/components/record-view";
import { Alert } from "@/components/ui";
import { lastCurrency } from "@/modules/assets/queries";
import { applicationChoices } from "@/modules/licences/queries";
import { hasFeature, requirePageAccess } from "@/modules/platform/auth/current";
import { LicenceForm } from "../licence-forms";

export const metadata: Metadata = { title: "Add licence" };

export default function NewLicencePage(props: PageProps<"/app/assets/licences/new">) {
  return (
    <Suspense fallback={LOADING}>
      <NewLicence {...props} />
    </Suspense>
  );
}

async function NewLicence({ searchParams }: PageProps<"/app/assets/licences/new">) {
  const user = await requirePageAccess("/app/assets/licences/new");
  if (!hasFeature(user, "assets.licences")) notFound();
  const showCosts = hasFeature(user, "assets.purchases");
  const [applications, currency, { application }] = await Promise.all([
    applicationChoices(user.tenant.id),
    showCosts ? lastCurrency(user.tenant.id) : null,
    searchParams,
  ]);
  return (
    <PageShell
      title="Add licence"
      back={{ href: "/app/assets/licences", label: "Software licences" }}
    >
      {applications.length === 0 ? (
        <Alert tone="info">
          A licence belongs to an application.{" "}
          <Link href="/app/applications" className="underline">
            Add the application
          </Link>{" "}
          first.
        </Alert>
      ) : (
        <LicenceForm
          licence={{
            currency,
            // From an application's page; an unknown id simply selects nothing.
            ...(typeof application === "string" ? { applicationId: application } : {}),
          }}
          applications={applications}
          showCosts={showCosts}
        />
      )}
    </PageShell>
  );
}
