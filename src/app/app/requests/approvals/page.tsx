import type { Metadata } from "next";
import { Suspense } from "react";
import { PageShell } from "@/components/page-shell";
import { LOADING } from "@/components/record-view";
import { requestsToDecide } from "@/modules/access-requests/queries";
import { requirePageAccess } from "@/modules/platform/auth/current";
import { RequestTable, RequestTabs } from "../request-ui";

export const metadata: Metadata = { title: "Requests to approve" };

export default function ApprovalsPage() {
  return (
    <Suspense fallback={LOADING}>
      <Approvals />
    </Suspense>
  );
}

async function Approvals() {
  const user = await requirePageAccess("/app/requests/approvals");
  const requests = await requestsToDecide(user.tenant.id, user.userId);
  const others = requests.filter((r) => !r.forMe);
  return (
    <PageShell title="Access requests">
      <RequestTabs user={user} active="/app/requests/approvals" />
      <RequestTable
        requests={requests.filter((r) => r.forMe)}
        empty="Nothing is waiting for your decision."
      />
      {others.length > 0 ? (
        <section className="flex flex-col gap-3">
          <h2 className="text-sm font-semibold">Waiting for other people</h2>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            As an access administrator you can step in when someone is away.
          </p>
          <RequestTable requests={others} empty="" />
        </section>
      ) : null}
    </PageShell>
  );
}
