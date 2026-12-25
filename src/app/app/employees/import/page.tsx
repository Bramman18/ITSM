import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ImportForm } from "@/components/import-form";
import { PageShell } from "@/components/page-shell";
import { LOADING } from "@/components/record-view";
import { EMPLOYEE_COLUMNS, EMPLOYEE_EXAMPLE } from "@/modules/employees/import-columns";
import { hasFeature, hasPermissions, requirePageAccess } from "@/modules/platform/auth/current";
import { importEmployeesAction } from "./actions";

export const metadata: Metadata = { title: "Import employees" };

export default function ImportEmployeesPage() {
  return (
    <Suspense fallback={LOADING}>
      <ImportEmployees />
    </Suspense>
  );
}

async function ImportEmployees() {
  const user = await requirePageAccess("/app/employees/import");
  if (!hasFeature(user, "employees.import")) notFound();
  return (
    <PageShell title="Import employees" back={{ href: "/app/employees", label: "Employees" }}>
      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        Add many employees at once. The file is checked first, and either every row is saved or
        none. Employees whose ID is already in Nexora are skipped and not changed.
      </p>
      <ImportForm
        action={importEmployeesAction}
        things={["employee", "employees"]}
        columns={EMPLOYEE_COLUMNS}
        example={EMPLOYEE_EXAMPLE}
        exampleName="nexora-employees-example.csv"
        createMissing={hasPermissions(user, "organisation:manage")}
      />
    </PageShell>
  );
}
