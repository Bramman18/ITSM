import type { Metadata } from "next";
import { Suspense } from "react";
import { PageShell } from "@/components/page-shell";
import { requireTenantPermission } from "@/modules/platform/auth/current";
import { listDepartments } from "@/modules/platform/organisation/service";
import { DepartmentForm } from "../department-form";
import { parentOptions } from "../tree";

export const metadata: Metadata = { title: "Add department" };

export default function NewDepartmentPage() {
  return (
    <PageShell
      title="Add department"
      back={{ href: "/app/organisation/departments", label: "Departments" }}
    >
      <Suspense fallback={<p className="text-sm text-zinc-500">Loading…</p>}>
        <NewDepartment />
      </Suspense>
    </PageShell>
  );
}

async function NewDepartment() {
  const user = await requireTenantPermission("organisation:manage");
  const rows = await listDepartments(user.tenant.id);
  return <DepartmentForm parents={parentOptions(rows)} />;
}
