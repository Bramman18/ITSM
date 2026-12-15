import type { Metadata } from "next";
import { Suspense } from "react";
import { requirePlatformAdmin } from "@/modules/platform/auth/current";
import { PlatformPage } from "../ui";
import { CreateTenantForm } from "./create-tenant-form";

export const metadata: Metadata = { title: "New tenant" };

export default function NewTenantPage() {
  return (
    <PlatformPage title="New tenant" back={{ href: "/app/platform/tenants", label: "Tenants" }}>
      <Suspense fallback={<p className="text-sm text-zinc-500">Loading…</p>}>
        <Guarded />
      </Suspense>
    </PlatformPage>
  );
}

async function Guarded() {
  await requirePlatformAdmin();
  return <CreateTenantForm />;
}
