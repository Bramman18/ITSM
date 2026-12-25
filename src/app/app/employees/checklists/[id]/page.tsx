import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { Badge } from "@/components/badge";
import { PageShell, formatDateTime, formatDay } from "@/components/page-shell";
import { Detail, DetailGrid, LOADING } from "@/components/record-view";
import { Alert } from "@/components/ui";
import { getChecklist } from "@/modules/checklists/queries";
import { DATE_LABELS, KIND_LABELS, TEAM_LABELS, isOverdue } from "@/modules/checklists/rules";
import { hasFeature, requirePageAccess } from "@/modules/platform/auth/current";
import { CancelForm, TaskForm } from "../checklist-forms";
import { ChecklistBadge } from "../checklist-ui";

export const metadata: Metadata = { title: "Checklist" };

const DONE: Record<string, string> = {
  started: "Checklist started. The people who have tasks have been notified.",
  saved: "Task saved.",
  completed: "That was the last task. The checklist is done.",
  cancelled: "Checklist cancelled.",
};

export default function ChecklistPage(props: PageProps<"/app/employees/checklists/[id]">) {
  return (
    <Suspense fallback={LOADING}>
      <Checklist {...props} />
    </Suspense>
  );
}

async function Checklist({ params, searchParams }: PageProps<"/app/employees/checklists/[id]">) {
  const user = await requirePageAccess("/app/employees/checklists/[id]");
  if (!hasFeature(user, "employees.checklists")) notFound();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const c = await getChecklist(user.tenant.id, { id, userId: user.userId });
  if (!c) notFound();
  const { done } = await searchParams;
  const now = new Date();
  const { applications, canSignIn, reports, equipment, licences } = c.stillOpen;
  const stillOpen = [
    ...(applications.length > 0 ? [`Access to ${applications.join(", ")}`] : []),
    ...(equipment.length > 0 ? [`Equipment: ${equipment.join(", ")}`] : []),
    ...(licences.length > 0 ? [`Software licences: ${licences.join(", ")}`] : []),
    ...(canSignIn ? ["A sign-in account that still works"] : []),
    ...(reports > 0 ? [reports === 1 ? "1 direct report" : `${reports} direct reports`] : []),
  ];

  return (
    <PageShell
      title={`${KIND_LABELS[c.kind]}: ${c.employee.name}`}
      back={{ href: "/app/employees/checklists", label: "Joining and leaving" }}
      actions={<ChecklistBadge {...c} />}
    >
      {typeof done === "string" && DONE[done] ? <Alert tone="info">{DONE[done]}</Alert> : null}
      {c.own ? (
        <Alert tone="info">This checklist is about you, so somebody else does the tasks.</Alert>
      ) : null}
      <DetailGrid>
        <Detail label="Employee">
          <Link href={`/app/employees/${c.employee.id}`} className="text-link hover:underline">
            {c.employee.name}
          </Link>
        </Detail>
        <Detail label={DATE_LABELS[c.kind]}>{formatDay(c.date)}</Detail>
        {hasFeature(user, "employees.reporting_lines") ? (
          <Detail label="Manager">{c.manager}</Detail>
        ) : null}
        <Detail label="Started">
          {formatDateTime(c.createdAt)} by {c.startedBy ?? "a former user"}
        </Detail>
        {c.closedAt ? (
          <Detail label={c.status === "DONE" ? "Done" : "Cancelled"}>
            {formatDateTime(c.closedAt)}
            {c.closedReason ? `: “${c.closedReason}”` : ""}
          </Detail>
        ) : null}
      </DetailGrid>

      {c.kind === "LEAVE" && c.status !== "CANCELLED" ? (
        <section className="flex flex-col gap-2 text-sm">
          <h2 className="font-semibold">Still open in Nexora</h2>
          {stillOpen.length === 0 ? (
            <p className="text-zinc-500">
              Nothing: no application access, equipment, licences, sign-in account or direct
              reports.
            </p>
          ) : (
            <ul className="ml-5 list-disc">
              {stillOpen.map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ul>
          )}
        </section>
      ) : null}

      <section className="flex flex-col gap-3">
        <h2 className="text-sm font-semibold">Tasks</h2>
        <ul className="bg-surface divide-y divide-zinc-200 rounded-lg border border-zinc-200 text-sm dark:divide-zinc-800 dark:border-zinc-800">
          {c.items.map((t) => (
            <li key={t.id} className="flex flex-wrap items-start justify-between gap-3 p-4">
              <div className="flex min-w-48 flex-1 flex-col gap-1">
                <span className="flex flex-wrap items-center gap-2 font-medium">
                  {t.title}
                  {t.state === "DONE" ? <Badge tone="green">Done</Badge> : null}
                  {t.state === "NOT_NEEDED" ? <Badge tone="grey">Not needed</Badge> : null}
                  {c.status === "OPEN" && isOverdue(t, now) ? (
                    <Badge tone="red">Overdue</Badge>
                  ) : null}
                </span>
                {t.details ? (
                  <span className="text-zinc-600 dark:text-zinc-400">{t.details}</span>
                ) : null}
                <span className="text-xs text-zinc-500">
                  {TEAM_LABELS[t.team]}
                  {t.mine && t.state === "OPEN" ? " (you)" : ""} · due {formatDay(t.dueDate)}
                </span>
                {t.at ? (
                  <span className="text-xs text-zinc-500">
                    {t.by ?? "A former user"}, {formatDateTime(t.at)}
                    {t.comment ? `: “${t.comment}”` : ""}
                  </span>
                ) : null}
              </div>
              {t.canChange ? (
                <TaskForm key={t.state} taskId={t.id} seen={t.state} title={t.title} />
              ) : null}
            </li>
          ))}
        </ul>
      </section>

      {c.administrator && !c.own && c.status === "OPEN" ? (
        <section className="bg-surface flex flex-col gap-3 rounded-lg border border-zinc-200 p-5 dark:border-zinc-800">
          <h2 className="text-sm font-semibold">Cancel the checklist</h2>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            For example when somebody does not join or leave after all. Tasks already done stay
            recorded.
          </p>
          <CancelForm id={c.id} />
        </section>
      ) : null}
    </PageShell>
  );
}
