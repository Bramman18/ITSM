import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { PageShell } from "@/components/page-shell";
import { LOADING } from "@/components/record-view";
import { TabLinks } from "@/components/tab-links";
import { Alert } from "@/components/ui";
import { DATE_LABELS, KINDS, KIND_LABELS } from "@/modules/checklists/rules";
import { getTemplate } from "@/modules/checklists/templates";
import { hasFeature, requirePageAccess } from "@/modules/platform/auth/current";
import { TemplateForm } from "../checklist-forms";

export const metadata: Metadata = { title: "Checklist tasks" };

const DONE: Record<string, string> = {
  saved: "Tasks saved. They are used for checklists started from now on.",
  reset: "The ready-made tasks are used again.",
};

export default function ChecklistTasksPage(props: PageProps<"/app/employees/checklists/tasks">) {
  return (
    <Suspense fallback={LOADING}>
      <ChecklistTasks {...props} />
    </Suspense>
  );
}

async function ChecklistTasks({ searchParams }: PageProps<"/app/employees/checklists/tasks">) {
  const user = await requirePageAccess("/app/employees/checklists/tasks");
  if (!hasFeature(user, "employees.own_checklists")) notFound();
  const query = await searchParams;
  const kind = z.enum(KINDS).catch("JOIN").parse(query.kind);
  const { tasks, own } = await getTemplate(user.tenant.id, kind);
  const href = (k: string) => `/app/employees/checklists/tasks?kind=${k}`;

  return (
    <PageShell
      title="Checklist tasks"
      back={{ href: "/app/employees/checklists", label: "Joining and leaving" }}
    >
      <TabLinks
        label="Kind of checklist"
        tabs={KINDS.map((k) => ({ href: href(k), label: KIND_LABELS[k] }))}
        active={href(kind)}
      />
      {typeof query.done === "string" && DONE[query.done] ? (
        <Alert tone="info">{DONE[query.done]}</Alert>
      ) : null}
      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        Days count from the {DATE_LABELS[kind].toLowerCase()}: −3 is three days before, 0 the day
        itself. Changes apply to checklists started from now on.{" "}
        {own ? "These are your own tasks." : "These are the ready-made tasks."}
      </p>
      <TemplateForm key={`${kind} ${JSON.stringify(tasks)}`} kind={kind} tasks={tasks} own={own} />
    </PageShell>
  );
}
