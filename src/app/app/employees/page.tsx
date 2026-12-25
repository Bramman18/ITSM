import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { z } from "zod";
import { Alert } from "@/components/ui";
import { countMatchingAccounts } from "@/modules/employees/accounts";
import { linkMatchingAction } from "./actions";
import { PageShell, primaryLinkClass, secondaryLinkClass } from "@/components/page-shell";
import { LOADING } from "@/components/record-view";
import { EMPLOYEE_STATUSES, listEmployees } from "@/modules/employees/service";
import { hasFeature, hasPermissions, requirePageAccess } from "@/modules/platform/auth/current";
import { listDepartments } from "@/modules/platform/organisation/service";
import { EmployeeStatusBadge, STATUS_LABELS } from "./employee-ui";

export const metadata: Metadata = { title: "Employees" };

/** Query-string filters; anything malformed is ignored rather than causing an error. */
const Query = z.object({
  q: z.string().max(100).optional().catch(undefined),
  status: z
    .enum([...EMPLOYEE_STATUSES, "all"])
    .optional()
    .catch(undefined),
  department: z.uuid().optional().catch(undefined),
  page: z.coerce.number().int().min(1).optional().catch(undefined),
});

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) || undefined;

export default function EmployeesPage(props: PageProps<"/app/employees">) {
  return (
    <Suspense fallback={LOADING}>
      <Employees {...props} />
    </Suspense>
  );
}

async function Employees({ searchParams }: PageProps<"/app/employees">) {
  const user = await requirePageAccess("/app/employees");
  const raw = await searchParams;
  const f = Query.parse({
    q: first(raw.q),
    status: first(raw.status),
    department: first(raw.department),
    page: first(raw.page),
  });
  const [result, departments] = await Promise.all([
    listEmployees(user.tenant.id, {
      q: f.q,
      status: f.status,
      departmentId: f.department,
      page: f.page,
    }),
    listDepartments(user.tenant.id),
  ]);
  const canManage = hasPermissions(user, "employee:manage");
  const canLink = hasPermissions(user, "employee:manage", "user:manage");
  const matching = canLink ? await countMatchingAccounts(user.tenant.id) : 0;
  const linked = Number(first(raw.linked));
  const imported = Number(first(raw.imported));
  const showManagers = hasFeature(user, "employees.reporting_lines");
  const filtered = Boolean(f.q || f.status || f.department);

  const pageHref = (page: number) => {
    const params = new URLSearchParams();
    if (f.q) params.set("q", f.q);
    if (f.status) params.set("status", f.status);
    if (f.department) params.set("department", f.department);
    params.set("page", String(page));
    return `/app/employees?${params}`;
  };

  return (
    <PageShell
      title="Employees"
      actions={
        <div className="flex flex-wrap justify-end gap-3">
          {hasFeature(user, "employees.checklists") ? (
            <Link href="/app/employees/checklists" className={secondaryLinkClass}>
              Checklists
            </Link>
          ) : null}
          {canManage && hasFeature(user, "employees.import") ? (
            <Link href="/app/employees/import" className={secondaryLinkClass}>
              Import
            </Link>
          ) : null}
          {canManage ? (
            <Link href="/app/employees/new" className={primaryLinkClass}>
              Add employee
            </Link>
          ) : null}
        </div>
      }
    >
      {imported > 0 ? (
        <Alert tone="info">
          {imported === 1 ? "1 employee was added." : `${imported} employees were added.`}
        </Alert>
      ) : null}
      {linked > 0 ? (
        <Alert tone="info">
          {linked === 1 ? "1 employee was linked" : `${linked} employees were linked`} to their
          sign-in account.
        </Alert>
      ) : null}
      {matching > 0 ? (
        <form
          action={linkMatchingAction}
          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-zinc-200 p-4 text-sm dark:border-zinc-800"
        >
          <span>
            {matching === 1
              ? "1 employee has the same email as a sign-in account that is not linked yet."
              : `${matching} employees have the same email as a sign-in account that is not linked yet.`}
          </span>
          <button
            type="submit"
            className="rounded-md border border-zinc-300 px-3 py-1.5 font-medium hover:border-blue-600 dark:border-zinc-700"
          >
            Link accounts
          </button>
        </form>
      ) : null}
      <form
        method="get"
        role="search"
        className="flex flex-wrap items-end gap-3 text-sm"
        aria-label="Find employees"
      >
        <label className="flex min-w-56 flex-1 flex-col gap-1">
          <span className="font-medium">Search</span>
          <input
            name="q"
            defaultValue={f.q}
            placeholder="Name, employee ID, email or job title"
            className="rounded-md border border-zinc-300 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-950"
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className="font-medium">Status</span>
          <select
            name="status"
            defaultValue={f.status ?? ""}
            className="rounded-md border border-zinc-300 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-950"
          >
            <option value="">Current (not left)</option>
            {EMPLOYEE_STATUSES.map((s) => (
              <option key={s} value={s}>
                {STATUS_LABELS[s]}
              </option>
            ))}
            <option value="all">Everyone</option>
          </select>
        </label>
        <label className="flex flex-col gap-1">
          <span className="font-medium">Department</span>
          <select
            name="department"
            defaultValue={f.department ?? ""}
            className="rounded-md border border-zinc-300 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-950"
          >
            <option value="">All departments</option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>
                {`${"  ".repeat(d.depth)}${d.name}`}
              </option>
            ))}
          </select>
        </label>
        <button
          type="submit"
          className="rounded-md border border-zinc-300 px-4 py-2 font-medium hover:border-blue-600 dark:border-zinc-700"
        >
          Find
        </button>
        {filtered ? (
          <Link href="/app/employees" className="py-2 text-blue-600 hover:underline">
            Clear
          </Link>
        ) : null}
      </form>

      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        {result.total} {result.total === 1 ? "employee" : "employees"}
        {filtered ? " found" : ` in ${user.tenant.name}`}.
      </p>

      {result.employees.length === 0 ? (
        <p className="rounded-lg border border-dashed border-zinc-300 p-6 text-sm text-zinc-500 dark:border-zinc-700">
          {filtered
            ? "No employees match these filters."
            : canManage
              ? "No employees yet. Use “Add employee” to record the first one."
              : "No employees have been recorded yet."}
        </p>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-zinc-200 dark:border-zinc-800">
          <table className="w-full text-left text-sm">
            <thead className="bg-zinc-50 text-xs text-zinc-500 uppercase dark:bg-zinc-900">
              <tr>
                <th className="px-4 py-3 font-medium">Name</th>
                <th className="px-4 py-3 font-medium">Employee ID</th>
                <th className="px-4 py-3 font-medium">Job title</th>
                <th className="px-4 py-3 font-medium">Department</th>
                {showManagers ? <th className="px-4 py-3 font-medium">Manager</th> : null}
                <th className="px-4 py-3 font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800">
              {result.employees.map((e) => (
                <tr key={e.id}>
                  <td className="px-4 py-3">
                    <Link
                      href={`/app/employees/${e.id}`}
                      className="font-medium text-blue-600 hover:underline"
                    >
                      {e.name}
                    </Link>
                  </td>
                  <td className="px-4 py-3 font-mono text-xs">{e.employeeNumber}</td>
                  <td className="px-4 py-3">{e.jobTitle ?? "—"}</td>
                  <td className="px-4 py-3">{e.department ?? "—"}</td>
                  {showManagers ? (
                    <td className="px-4 py-3">
                      {e.manager ? (
                        <Link
                          href={`/app/employees/${e.manager.id}`}
                          className="text-blue-600 hover:underline"
                        >
                          {e.manager.name}
                        </Link>
                      ) : (
                        "—"
                      )}
                    </td>
                  ) : null}
                  <td className="px-4 py-3">
                    <EmployeeStatusBadge status={e.status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {result.pages > 1 ? (
        <nav aria-label="Pages" className="flex items-center gap-4 text-sm">
          {result.page > 1 ? (
            <Link href={pageHref(result.page - 1)} className="text-blue-600 hover:underline">
              ← Previous
            </Link>
          ) : null}
          <span className="text-zinc-500">
            Page {result.page} of {result.pages}
          </span>
          {result.page < result.pages ? (
            <Link href={pageHref(result.page + 1)} className="text-blue-600 hover:underline">
              Next →
            </Link>
          ) : null}
        </nav>
      ) : null}
    </PageShell>
  );
}
