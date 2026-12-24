import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PageShell, primaryLinkClass } from "@/components/page-shell";
import { LOADING } from "@/components/record-view";
import { myRequests } from "@/modules/access-requests/queries";
import { requirePageAccess } from "@/modules/platform/auth/current";
import { RequestTable, RequestTabs } from "./request-ui";

export const metadata: Metadata = { title: "My requests" };

export default function MyRequestsPage() {
  return (
    <Suspense fallback={LOADING}>
      <MyRequests />
    </Suspense>
  );
}

async function MyRequests() {
  const user = await requirePageAccess("/app/requests");
  const requests = await myRequests(user.tenant.id, user.userId);
  return (
    <PageShell
      title="Access requests"
      actions={
        <Link href="/app/requests/new" className={primaryLinkClass}>
          Request access
        </Link>
      }
    >
      <RequestTabs user={user} active="/app/requests" />
      <RequestTable
        requests={requests}
        showEmployee={false}
        empty="You have not requested anything yet. Use “Request access” to ask for an application."
      />
    </PageShell>
  );
}
