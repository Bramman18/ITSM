import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { PageShell } from "@/components/page-shell";
import { hasPermissions, requirePageAccess } from "@/modules/platform/auth/current";
import { getDepartment, listDepartments } from "@/modules/platform/organisation/service";
import { deleteDepartmentAction } from "../../actions";
import { DeleteForm } from "../../org-client";
import { Detail, DetailGrid, HistoryList, LOADING } from "@/components/record-view";
import { DepartmentForm } from "../department-form";
import { parentOptions } from "../tree";

export const metadata: Metadata = { title: "Department" };

const LABELS: Record<string, string> = {
  name: "Name",
  code: "Code",
  costCentre: "Cost centre",
  parentId: "Part of",
};

export default function DepartmentPage(props: PageProps<"/app/organisation/departments/[id]">) {
  return (
    <Suspense fallback={LOADING}>
      <Department {...props} />
    </Suspense>
  );
}

async function Department({
  params,
  searchParams,
}: PageProps<"/app/organisation/departments/[id]">) {
  const user = await requirePageAccess("/app/organisation/departments/[id]");
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();

  const [department, rows, query] = await Promise.all([
    getDepartment(user.tenant.id, id),
    listDepartments(user.tenant.id),
    searchParams,
  ]);
  if (!department) notFound();
  const canManage = hasPermissions(user, "organisation:manage");
  const names = new Map(rows.map((r) => [r.id, r.name]));
  const notice = query.created
    ? "Department added."
    : query.saved
      ? "Department saved."
      : undefined;

  return (
    <PageShell
      title={department.name}
      back={{ href: "/app/organisation/departments", label: "Departments" }}
    >
      {canManage ? (
        <DepartmentForm
          // Remount after each save so the form starts from the saved values.
          key={`${department.name}|${department.code}|${department.costCentre}|${department.parentId}`}
          notice={notice}
          id={department.id}
          department={{
            name: department.name,
            code: department.code,
            costCentre: department.costCentre,
            parentId: department.parentId,
          }}
          parents={parentOptions(rows, department.id)}
        />
      ) : (
        <DetailGrid>
          <Detail label="Part of">{department.parent?.name ?? "Top level"}</Detail>
          <Detail label="Code">{department.code}</Detail>
          <Detail label="Cost centre">{department.costCentre}</Detail>
        </DetailGrid>
      )}

      <section className="flex flex-col gap-2 text-sm">
        <h2 className="font-semibold">Sub-departments</h2>
        {department.children.length === 0 ? (
          <p className="text-zinc-500">None.</p>
        ) : (
          <ul className="flex flex-wrap gap-2">
            {department.children.map((c) => (
              <li key={c.id}>
                <Link
                  href={`/app/organisation/departments/${c.id}`}
                  className="rounded-md border border-zinc-200 px-2 py-1 text-blue-600 hover:border-blue-600 dark:border-zinc-800"
                >
                  {c.name}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      {canManage ? (
        <section className="flex flex-col gap-2 text-sm">
          <h2 className="font-semibold">Remove department</h2>
          <p className="text-zinc-600 dark:text-zinc-400">
            A department with sub-departments or employees cannot be removed. Its history stays in
            the audit log.
          </p>
          <DeleteForm
            id={department.id}
            action={deleteDepartmentAction}
            label="Remove department"
            confirmText={`Remove the department “${department.name}”?`}
          />
        </section>
      ) : null}

      <HistoryList
        entries={department.history}
        labels={LABELS}
        show={(field, value) =>
          field === "parentId" ? (names.get(value) ?? "a removed department") : value
        }
      />
    </PageShell>
  );
}
