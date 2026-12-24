import type { Metadata } from "next";
import { Suspense } from "react";
import { PageShell } from "@/components/page-shell";
import { LOADING } from "@/components/record-view";
import { Alert } from "@/components/ui";
import { requestableApplications } from "@/modules/access-requests/queries";
import { requirePageAccess } from "@/modules/platform/auth/current";
import { SubmitForm } from "../request-forms";

export const metadata: Metadata = { title: "Request access" };

export default function NewRequestPage(props: PageProps<"/app/requests/new">) {
  return (
    <Suspense fallback={LOADING}>
      <NewRequest {...props} />
    </Suspense>
  );
}

async function NewRequest({ searchParams }: PageProps<"/app/requests/new">) {
  const user = await requirePageAccess("/app/requests/new");
  const [{ linked, applications }, query] = await Promise.all([
    requestableApplications(user.tenant.id, user.userId),
    searchParams,
  ]);
  const wanted = applications.find((a) => a.id === query.application)?.id;
  return (
    <PageShell title="Request access" back={{ href: "/app/requests", label: "Access requests" }}>
      {!linked ? (
        <Alert tone="info">
          Your account is not linked to an employee record yet, so Nexora does not know who should
          approve. Ask your organisation administrator to link it.
        </Alert>
      ) : applications.length === 0 ? (
        <Alert tone="info">There is nothing more you can request at the moment.</Alert>
      ) : (
        <SubmitForm
          applications={applications.map((a) => ({ value: a.id, label: a.name }))}
          selected={wanted}
        />
      )}
    </PageShell>
  );
}
