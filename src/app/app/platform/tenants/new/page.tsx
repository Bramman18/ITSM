import type { Metadata } from "next";
import { Suspense } from "react";
import { requirePageAccess } from "@/modules/platform/auth/current";
import { PageShell } from "@/components/page-shell";
import { CreateTenantForm } from "./create-tenant-form";

export const metadata: Metadata = { title: "New tenant" };

export default function NewTenantPage() {
  return (
    <PageShell title="New tenant" back={{ href: "/app/platform/tenants", label: "Tenants" }}>
      <Suspense fallback={<p className="text-sm text-zinc-500">Loading…</p>}>
        <Guarded />
      </Suspense>
    </PageShell>
  );
}

async function Guarded() {
  await requirePageAccess("/app/platform/tenants/new");
  return <CreateTenantForm />;
}
