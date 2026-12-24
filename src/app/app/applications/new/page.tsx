import type { Metadata } from "next";
import { Suspense } from "react";
import { PageShell } from "@/components/page-shell";
import { LOADING } from "@/components/record-view";
import { employeeOptions } from "@/modules/employees/service";
import { hasFeature, requirePageAccess } from "@/modules/platform/auth/current";
import { ApplicationForm } from "../application-form";

export const metadata: Metadata = { title: "Add application" };

export default function NewApplicationPage() {
  return (
    <Suspense fallback={LOADING}>
      <NewApplication />
    </Suspense>
  );
}

async function NewApplication() {
  const user = await requirePageAccess("/app/applications/new");
  return (
    <PageShell title="Add application" back={{ href: "/app/applications", label: "Applications" }}>
      <ApplicationForm
        employees={
          hasFeature(user, "applications.owners") ? await employeeOptions(user.tenant.id) : null
        }
      />
    </PageShell>
  );
}
