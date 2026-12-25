import type { Metadata } from "next";
import { Suspense } from "react";
import { PageShell } from "@/components/page-shell";
import { LOADING } from "@/components/record-view";
import { employeeOptions } from "@/modules/employees/service";
import { hasFeature, requirePageAccess } from "@/modules/platform/auth/current";
import { listDepartments, listLocations } from "@/modules/platform/organisation/service";
import { parentOptions } from "../../organisation/departments/tree";
import { EmployeeForm } from "../employee-form";

export const metadata: Metadata = { title: "Add employee" };

export default function NewEmployeePage() {
  return (
    <Suspense fallback={LOADING}>
      <NewEmployee />
    </Suspense>
  );
}

async function NewEmployee() {
  const user = await requirePageAccess("/app/employees/new");
  const [departments, locations, managers] = await Promise.all([
    listDepartments(user.tenant.id),
    listLocations(user.tenant.id),
    hasFeature(user, "employees.reporting_lines") ? employeeOptions(user.tenant.id) : null,
  ]);
  return (
    <PageShell title="Add employee" back={{ href: "/app/employees", label: "Employees" }}>
      <EmployeeForm
        departments={parentOptions(departments)}
        locations={locations.map((l) => ({ value: l.id, label: l.name }))}
        managers={managers}
        offerChecklist={hasFeature(user, "employees.checklists")}
      />
    </PageShell>
  );
}
