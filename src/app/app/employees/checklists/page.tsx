import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { PageShell, formatDay, secondaryLinkClass } from "@/components/page-shell";
import { LOADING } from "@/components/record-view";
import { TabLinks } from "@/components/tab-links";
import { listChecklists, myTasks } from "@/modules/checklists/queries";
import { KIND_LABELS, isOverdue } from "@/modules/checklists/rules";
import { hasFeature, hasPermissions, requirePageAccess } from "@/modules/platform/auth/current";
import { ChecklistBadge } from "./checklist-ui";

export const metadata: Metadata = { title: "Checklists" };

const Query = z.object({
  view: z.enum(["mine", "open", "ended"]).optional().catch(undefined),
  page: z.coerce.number().int().min(1).optional().catch(undefined),
});

export default function ChecklistsPage(props: PageProps<"/app/employees/checklists">) {
  return (
    <Suspense fallback={LOADING}>
      <Checklists {...props} />
    </Suspense>
  );
}

const th = "px-4 py-3 font-medium";
const td = "px-4 py-3";

async function Checklists({ searchParams }: PageProps<"/app/employees/checklists">) {
  const user = await requirePageAccess("/app/employees/checklists");
  if (!hasFeature(user, "employees.checklists")) notFound();
  const query = Query.parse(await searchParams);
  const canManage = hasPermissions(user, "employee:manage");
  const view = canManage ? (query.view ?? "mine") : "mine";
  const tasks = await myTasks(user.tenant.id, user.userId);
  const list =
    view === "mine"
      ? null
      : await listChecklists(user.tenant.id, { ended: view === "ended", page: query.page });
  const now = new Date();
  const href = (v: string) => `/app/employees/checklists?view=${v}`;
  const late = <span className="text-red-700 dark:text-red-300"> (overdue)</span>;

  return (
    <PageShell
      title="Joining and leaving"
      back={{ href: "/app/employees", label: "Employees" }}
      actions={
        canManage && hasFeature(user, "employees.own_checklists") ? (
          <Link href="/app/employees/checklists/tasks" className={secondaryLinkClass}>
            Change the tasks
          </Link>
        ) : null
      }
    >
      {canManage ? (
        <TabLinks
          label="Checklists"
          tabs={[
            { href: href("mine"), label: `My tasks (${tasks.length})` },
            { href: href("open"), label: "Open checklists" },
            { href: href("ended"), label: "Ended" },
          ]}
          active={href(view)}
        />
      ) : null}

      {(list ? list.checklists.length : tasks.length) === 0 ? (
        <p className="rounded-lg border border-dashed border-zinc-300 p-6 text-sm text-zinc-500 dark:border-zinc-700">
          {view === "mine" ? "There is nothing for you to do." : "No checklists here."}
          {canManage && view !== "ended" ? " Start a checklist on an employee's page." : ""}
        </p>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-zinc-200 dark:border-zinc-800">
          <table className="w-full text-left text-sm">
            <thead className="bg-zinc-50 text-xs text-zinc-500 uppercase dark:bg-zinc-900">
              {list ? (
                <tr>
                  <th className={th}>Employee</th>
                  <th className={th}>Checklist</th>
                  <th className={th}>Date</th>
                  <th className={th}>{view === "open" ? "Next task due" : "Result"}</th>
                </tr>
              ) : (
                <tr>
                  <th className={th}>Task</th>
                  <th className={th}>For</th>
                  <th className={th}>Due</th>
                </tr>
              )}
            </thead>
            <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800">
              {list
                ? list.checklists.map((c) => (
                    <tr key={c.id}>
                      <td className={td}>
                        <Link
                          href={`/app/employees/checklists/${c.id}`}
                          className="font-medium text-blue-600 hover:underline"
                        >
                          {c.employee.name}
                        </Link>
                      </td>
                      <td className={td}>{KIND_LABELS[c.kind]}</td>
                      <td className={`${td} whitespace-nowrap`}>{formatDay(c.date)}</td>
                      <td className={td}>
                        <div className="flex flex-wrap items-center gap-2">
                          {c.status === "OPEN" && c.nextDue ? (
                            <span className="whitespace-nowrap">
                              {formatDay(c.nextDue)}
                              {isOverdue({ state: "OPEN", dueDate: c.nextDue }, now) ? late : null}
                            </span>
                          ) : null}
                          <ChecklistBadge {...c} />
                        </div>
                      </td>
                    </tr>
                  ))
                : tasks.map((t) => (
                    <tr key={t.id}>
                      <td className={td}>
                        <Link
                          href={`/app/employees/checklists/${t.checklistId}`}
                          className="font-medium text-blue-600 hover:underline"
                        >
                          {t.title}
                        </Link>
                      </td>
                      <td className={td}>
                        {t.employee}
                        <div className="text-xs text-zinc-500">{KIND_LABELS[t.kind]}</div>
                      </td>
                      <td className={`${td} whitespace-nowrap`}>
                        {formatDay(t.dueDate)}
                        {isOverdue(t, now) ? late : null}
                      </td>
                    </tr>
                  ))}
            </tbody>
          </table>
        </div>
      )}
      {list && list.pages > 1 ? (
        <nav aria-label="Pages" className="flex items-center gap-4 text-sm">
          {list.page > 1 ? (
            <Link
              href={`${href(view)}&page=${list.page - 1}`}
              className="text-blue-600 hover:underline"
            >
              ← Previous
            </Link>
          ) : null}
          <span className="text-zinc-500">
            Page {list.page} of {list.pages}
          </span>
          {list.page < list.pages ? (
            <Link
              href={`${href(view)}&page=${list.page + 1}`}
              className="text-blue-600 hover:underline"
            >
              Next →
            </Link>
          ) : null}
        </nav>
      ) : null}
    </PageShell>
  );
}
