import type { Metadata } from "next";
import { Suspense } from "react";
import { PageShell } from "@/components/page-shell";
import { requireTenantPermission } from "@/modules/platform/auth/current";
import { listTenantRoles } from "@/modules/platform/users/service";
import { InviteForm } from "./invite-form";

export const metadata: Metadata = { title: "Invite person" };

export default function InvitePage() {
  return (
    <PageShell title="Invite person" back={{ href: "/app/people", label: "People" }}>
      <Suspense fallback={<p className="text-sm text-zinc-500">Loading…</p>}>
        <Invite />
      </Suspense>
    </PageShell>
  );
}

async function Invite() {
  const user = await requireTenantPermission("user:manage", "role:manage");
  const roles = await listTenantRoles(user.tenant.id);
  return <InviteForm roles={roles} />;
}
