import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { PageShell, formatDay } from "@/components/page-shell";
import { Detail, DetailGrid, HistoryList, LOADING } from "@/components/record-view";
import { employeeEquipment } from "@/modules/assets/queries";
import { applicationsOwnedBy } from "@/modules/applications/service";
import { accountChoices } from "@/modules/employees/accounts";
import { employeeNames, employeeOptions, getEmployee } from "@/modules/employees/service";
import { listChecklists } from "@/modules/checklists/queries";
import { KINDS, KIND_LABELS } from "@/modules/checklists/rules";
import { Alert } from "@/components/ui";
import { employeeLicences } from "@/modules/licences/queries";
import { hasFeature, hasPermissions, requirePageAccess } from "@/modules/platform/auth/current";
import { listDepartments, listLocations } from "@/modules/platform/organisation/service";
import { parentOptions } from "../../organisation/departments/tree";
import { ChecklistBadge } from "../checklists/checklist-ui";
import { StartForm } from "../checklists/checklist-forms";
import { AccountForm } from "./account-form";
import { EmployeeForm } from "../employee-form";
import { EmployeeStatusBadge, STATUS_LABELS, TYPE_LABELS } from "../employee-ui";

export const metadata: Metadata = { title: "Employee" };

const LABELS: Record<string, string> = {
  employeeNumber: "Employee ID",
  firstName: "First name",
  lastName: "Last name",
  workEmail: "Work email",
  jobTitle: "Job title",
  employmentType: "Employment type",
  status: "Status",
  startDate: "Start date",
  exitDate: "Exit date",
  departmentId: "Department",
  locationId: "Location",
  managerId: "Manager",
  account: "Sign-in account",
};

export default function EmployeePage(props: PageProps<"/app/employees/[id]">) {
  return (
    <Suspense fallback={LOADING}>
      <Employee {...props} />
    </Suspense>
  );
}

async function Employee({ params, searchParams }: PageProps<"/app/employees/[id]">) {
  const user = await requirePageAccess("/app/employees/[id]");
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const tenantId = user.tenant.id;

  const [employee, departments, locations, query] = await Promise.all([
    getEmployee(tenantId, id),
    listDepartments(tenantId),
    listLocations(tenantId),
    searchParams,
  ]);
  if (!employee) notFound();
  const canManage = hasPermissions(user, "employee:manage");
  const accounts = hasPermissions(user, "employee:manage", "user:manage")
    ? await accountChoices(tenantId, id)
    : null;
  const showManagers = hasFeature(user, "employees.reporting_lines");
  const showOwned = hasFeature(user, "applications.owners");
  const applications =
    showOwned && hasPermissions(user, "application:read")
      ? await applicationsOwnedBy(tenantId, id)
      : null;

  const equipment =
    hasFeature(user, "assets.assignments") && hasPermissions(user, "asset:read")
      ? await employeeEquipment(tenantId, id)
      : null;

  const licences =
    hasFeature(user, "assets.licence_people") && hasPermissions(user, "asset:read")
      ? await employeeLicences(tenantId, id)
      : null;

  // Names for ids in the history: managers, departments and locations.
  const managerIds = employee.history.flatMap((h) =>
    ["before", "after"].map(
      (side) => (h.metadata[side] as Record<string, unknown> | undefined)?.managerId,
    ),
  );
  const people = await employeeNames(
    tenantId,
    managerIds.filter((m): m is string => typeof m === "string"),
  );
  const places = new Map([...departments, ...locations].map((r) => [r.id, r.name]));
  const show = (field: string, value: string) => {
    if (field === "managerId") return people.get(value) ?? "a removed employee";
    if (field === "departmentId" || field === "locationId") return places.get(value) ?? "removed";
    if (field === "status") return STATUS_LABELS[value as keyof typeof STATUS_LABELS] ?? value;
    if (field === "employmentType") return TYPE_LABELS[value as keyof typeof TYPE_LABELS] ?? value;
    return value;
  };

  const checklists =
    canManage && hasFeature(user, "employees.checklists")
      ? {
          open: (await listChecklists(tenantId, { ended: false, employeeId: id })).checklists,
          ended: (await listChecklists(tenantId, { ended: true, employeeId: id })).checklists,
        }
      : null;

  const notice = query.created
    ? "Employee added."
    : query.saved
      ? query.saved === "moved" && checklists
        ? "Employee saved. If this is a new job rather than a correction, start a checklist for it below."
        : "Employee saved."
      : query.account
        ? "Sign-in account saved."
        : undefined;

  return (
    <PageShell
      title={employee.name}
      back={{ href: "/app/employees", label: "Employees" }}
      actions={<EmployeeStatusBadge status={employee.status} />}
    >
      {canManage ? (
        <EmployeeForm
          // Remount after each save so the form starts from the saved values.
          key={employee.history[0]?.id ?? employee.id}
          id={employee.id}
          notice={notice}
          employee={employee}
          departments={parentOptions(departments)}
          locations={locations.map((l) => ({ value: l.id, label: l.name }))}
          managers={
            showManagers
              ? (await employeeOptions(tenantId, [employee.managerId])).filter(
                  (m) => m.value !== employee.id,
                )
              : null
          }
        />
      ) : (
        <DetailGrid>
          <Detail label="Employee ID">{employee.employeeNumber}</Detail>
          <Detail label="Work email">{employee.workEmail}</Detail>
          <Detail label="Job title">{employee.jobTitle}</Detail>
          <Detail label="Employment type">{TYPE_LABELS[employee.employmentType]}</Detail>
          <Detail label="Department">{employee.department?.name}</Detail>
          <Detail label="Location">{employee.location?.name}</Detail>
          {showManagers ? (
            <Detail label="Manager">
              {employee.manager ? (
                <Link
                  href={`/app/employees/${employee.manager.id}`}
                  className="text-blue-600 hover:underline"
                >
                  {employee.manager.name}
                </Link>
              ) : null}
            </Detail>
          ) : null}
          <Detail label="Start date">{employee.startDate}</Detail>
          <Detail label="Exit date">{employee.exitDate}</Detail>
        </DetailGrid>
      )}

      {accounts ? (
        <section className="flex flex-col gap-3 rounded-lg border border-zinc-200 p-5 text-sm dark:border-zinc-800">
          <h2 className="font-semibold">Sign-in account</h2>
          {employee.status === "EXITED" && accounts.linked?.canSignIn ? (
            <Alert>
              This employee has left, but {accounts.linked.name} can still sign in.{" "}
              <Link href={`/app/people/${accounts.linked.userId}`} className="underline">
                Suspend or remove the account
              </Link>
            </Alert>
          ) : null}
          <AccountForm
            key={accounts.linked?.userId ?? "none"}
            employeeId={employee.id}
            options={accounts.options}
            linked={accounts.linked?.userId ?? null}
            suggested={
              accounts.options.find(
                (a) => employee.workEmail && a.email.toLowerCase() === employee.workEmail,
              )?.value ?? null
            }
          />
        </section>
      ) : null}

      {checklists ? (
        <section className="flex flex-col gap-3 rounded-lg border border-zinc-200 p-5 text-sm dark:border-zinc-800">
          <h2 className="font-semibold">Checklists</h2>
          {[...checklists.open, ...checklists.ended].map((c) => (
            <div key={c.id} className="flex flex-wrap items-center gap-3">
              <Link
                href={`/app/employees/checklists/${c.id}`}
                className="font-medium text-blue-600 hover:underline"
              >
                {KIND_LABELS[c.kind]}, {formatDay(c.date)}
              </Link>
              <ChecklistBadge {...c} />
            </div>
          ))}
          <StartForm
            key={checklists.open.length}
            employeeId={employee.id}
            kinds={KINDS.filter(
              (k) =>
                !checklists.open.some((c) => c.kind === k) &&
                (k === "LEAVE" || employee.status !== "EXITED"),
            )}
          />
        </section>
      ) : null}

      {showManagers ? (
        <section className="flex flex-col gap-2 text-sm">
          <h2 className="font-semibold">Direct reports</h2>
          {employee.reports.length === 0 ? (
            <p className="text-zinc-500">None.</p>
          ) : (
            <ul className="flex flex-wrap gap-2">
              {employee.reports.map((r) => (
                <li key={r.id}>
                  <Link
                    href={`/app/employees/${r.id}`}
                    className="rounded-md border border-zinc-200 px-2 py-1 text-blue-600 hover:border-blue-600 dark:border-zinc-800"
                  >
                    {r.name}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : null}

      {equipment ? (
        <section className="flex flex-col gap-2 text-sm">
          <h2 className="font-semibold">Equipment</h2>
          {employee.status === "EXITED" && equipment.length > 0 ? (
            <Alert>This employee has left but still has equipment.</Alert>
          ) : null}
          {equipment.length === 0 ? (
            <p className="text-zinc-500">None.</p>
          ) : (
            <ul className="flex flex-wrap gap-2">
              {equipment.map((a) => (
                <li key={a.id}>
                  <Link
                    href={`/app/assets/${a.id}`}
                    className="rounded-md border border-zinc-200 px-2 py-1 text-blue-600 hover:border-blue-600 dark:border-zinc-800"
                  >
                    {a.name} ({a.tag})
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : null}

      {licences ? (
        <section className="flex flex-col gap-2 text-sm">
          <h2 className="font-semibold">Software licences</h2>
          {employee.status === "EXITED" && licences.length > 0 ? (
            <Alert>This employee has left but still has software licences.</Alert>
          ) : null}
          {licences.length === 0 ? (
            <p className="text-zinc-500">None.</p>
          ) : (
            <ul className="flex flex-wrap gap-2">
              {licences.map((a) => (
                <li key={a.id}>
                  <Link
                    href={`/app/assets/licences/${a.id}`}
                    className="rounded-md border border-zinc-200 px-2 py-1 text-blue-600 hover:border-blue-600 dark:border-zinc-800"
                  >
                    {a.name}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : null}

      {applications ? (
        <section className="flex flex-col gap-2 text-sm">
          <h2 className="font-semibold">Responsible for applications</h2>
          {applications.length === 0 ? (
            <p className="text-zinc-500">None.</p>
          ) : (
            <ul className="flex flex-wrap gap-2">
              {applications.map((a) => (
                <li key={a.id}>
                  <Link
                    href={`/app/applications/${a.id}`}
                    className="rounded-md border border-zinc-200 px-2 py-1 text-blue-600 hover:border-blue-600 dark:border-zinc-800"
                  >
                    {a.name}
                    {a.backup ? " (backup)" : ""}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : null}

      <HistoryList entries={employee.history} labels={LABELS} show={show} />
    </PageShell>
  );
}
